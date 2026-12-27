const { randomUUID } = require("crypto");
const { getRedis } = require("../bus");
const clientIp = require("../clientIp");

// Sliding window, checked and recorded atomically
const SCRIPT = `
local now = redis.call('TIME')
local ms = now[1] * 1000 + math.floor(now[2] / 1000)
redis.call('ZREMRANGEBYSCORE', KEYS[1], 0, ms - ARGV[2])
local count = redis.call('ZCARD', KEYS[1])
if count >= tonumber(ARGV[1]) then
  local first = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  return first[2] + ARGV[2] - ms
end
redis.call('ZADD', KEYS[1], ms, ARGV[3])
redis.call('PEXPIRE', KEYS[1], ARGV[2])
return 0
`;

const memory = new Map();

setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of memory) {
        if (now - entry.times.at(-1) >= entry.windowMs) memory.delete(key);
    }
}, 30000).unref();

function memoryHit(key, limit, windowMs) {
    const now = Date.now();
    const times = (memory.get(key)?.times || [])
        .filter(time => now - time < windowMs);

    if (times.length >= limit) return times[0] + windowMs - now;

    times.push(now);
    memory.set(key, { times, windowMs });
    return 0;
}

// Returns 0 when allowed, otherwise milliseconds to wait
async function hit(key, limit, windowMs) {
    const redis = getRedis();

    if (redis) {
        try {
            return Math.max(0, Number(await redis.eval(
                SCRIPT, 1, `krikbuzz:rl:${key}`,
                limit, windowMs, randomUUID()
            )));
        } catch {
            // Redis is down: limit within this instance
        }
    }

    return memoryHit(key, limit, windowMs);
}

async function clear(key) {
    memory.delete(key);
    await getRedis()?.del(`krikbuzz:rl:${key}`).catch(() => {});
}

function reject(res, waitMs, message) {
    const seconds = Math.max(1, Math.ceil(waitMs / 1000));
    res.set("Retry-After", String(seconds));
    return res.status(429).json({
        message: message || `Too many requests. Try again in ${seconds}s.`
    });
}

const byIp = req => clientIp(req);
const byUser = req => req.user.userId;

function rateLimit({ name, limit, windowMs, key = byIp, message }) {
    return async (req, res, next) => {
        const wait = await hit(`${name}:${key(req)}`, limit, windowMs);
        if (wait > 0) return reject(res, wait, message);
        next();
    };
}

module.exports = { rateLimit, hit, clear, reject, byIp, byUser };
