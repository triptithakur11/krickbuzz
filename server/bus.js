const { randomUUID } = require("crypto");
const { Redis } = require("ioredis");
const config = require("./config");
const log = require("./logger");

const CHANNEL = "krikbuzz:live";
const instanceId = randomUUID();
const handlers = new Set();

let redis = null;
let subscriber = null;

if (config.redisUrl) {
    redis = new Redis(config.redisUrl, {
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        commandTimeout: 1000
    });
    subscriber = new Redis(config.redisUrl, { maxRetriesPerRequest: null });

    let lastWarning = 0;
    for (const client of [redis, subscriber]) {
        client.on("error", error => {
            if (Date.now() - lastWarning < 10000) return;
            lastWarning = Date.now();
            log.warn("redis unavailable", { error: error.message || error.code });
        });
    }

    subscriber.subscribe(CHANNEL).catch(error =>
        log.error("redis subscribe failed", { error: error.message })
    );

    subscriber.on("message", (channel, raw) => {
        try {
            const { from, data } = JSON.parse(raw);
            if (from !== instanceId) deliver(data);
        } catch (error) {
            log.warn("bad bus message", { error: error.message });
        }
    });
}

function deliver(data) {
    for (const handler of handlers) handler(data);
}

function publish(data) {
    deliver(data);

    if (redis?.status === "ready") {
        redis.publish(CHANNEL, JSON.stringify({ from: instanceId, data }))
            .catch(error =>
                log.warn("redis publish failed", { error: error.message })
            );
    }
}

function subscribe(handler) {
    handlers.add(handler);
}

function getRedis() {
    return redis?.status === "ready" ? redis : null;
}

function closeBus() {
    redis?.disconnect();
    subscriber?.disconnect();
}

module.exports = { publish, subscribe, getRedis, closeBus, instanceId };
