const { WebSocketServer, WebSocket } = require("ws");
const prisma = require("./db");
const bus = require("./bus");
const clientIp = require("./clientIp");
const config = require("./config");
const log = require("./logger");

const PAGE = 200;
const MAX_CACHED_PAGES = 200;
const MAX_SOCKETS_PER_IP = 300;
const HIGH_WATER = 1024 * 1024;
const DROP_AT = 8 * 1024 * 1024;
const CLOSE_GRACE_MS = 2000;

let wss;
let heartbeat;

const socketsPerIp = new Map();
const latestSeq = new Map();
const pages = new Map();

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function noteSeq(matchId, seq) {
    if (seq > (latestSeq.get(matchId) ?? 0)) latestSeq.set(matchId, seq);
}

async function loadPage(matchId, page) {
    const balls = await prisma.ball.findMany({
        where: {
            matchId,
            seq: { gt: page * PAGE, lte: (page + 1) * PAGE }
        },
        orderBy: { seq: "asc" }
    });

    return balls.map(ball => ({
        seq: ball.seq,
        frame: JSON.stringify({ type: "ball", seq: ball.seq, matchId, ball })
    }));
}

function getPage(matchId, page) {
    const settled = (page + 1) * PAGE < (latestSeq.get(matchId) ?? 0) - 50;
    if (!settled) return loadPage(matchId, page);

    const key = `${matchId}:${page}`;
    let entry = pages.get(key);

    if (!entry) {
        entry = loadPage(matchId, page);
        entry.catch(() => pages.delete(key));
        if (pages.size >= MAX_CACHED_PAGES) {
            pages.delete(pages.keys().next().value);
        }
        pages.set(key, entry);
    }

    return entry;
}

async function drained(socket) {
    const deadline = Date.now() + 30000;
    while (socket.bufferedAmount > HIGH_WATER) {
        if (socket.readyState !== WebSocket.OPEN) return false;
        if (Date.now() > deadline) {
            socket.terminate();
            return false;
        }
        await wait(50);
    }
    return socket.readyState === WebSocket.OPEN;
}

// Live messages wait in socket.pending until the replay is done
async function replay(socket) {
    socket.replaying = true;

    try {
        while (await drained(socket)) {
            const before = socket.lastSeq;
            const balls = await getPage(
                socket.matchId, Math.floor(before / PAGE)
            );

            for (const { seq, frame } of balls) {
                if (seq <= socket.lastSeq) continue;
                socket.lastSeq = seq;
                socket.send(frame);
            }

            const behind =
                socket.lastSeq < (latestSeq.get(socket.matchId) ?? 0);
            if (socket.lastSeq === before && !behind) break;
            if (socket.lastSeq === before) await wait(100);
            await new Promise(setImmediate);
        }

        // No await below, so nothing can slip in between
        const pending = socket.pending;
        socket.pending = [];
        socket.replaying = false;
        for (const data of pending) send(socket, data);
    } catch (error) {
        log.error("replay failed", { error: error.message });
        refuse(socket, 1011, "Replay failed");
    }
}

function send(socket, data, frame = JSON.stringify(data)) {
    if (socket.readyState !== WebSocket.OPEN) return;

    if (socket.replaying) {
        socket.pending.push(data);
        return;
    }

    if (socket.bufferedAmount > DROP_AT) return socket.terminate();

    if (data.type === "ball") {
        if (data.seq <= socket.lastSeq) return;

        if (data.seq > socket.lastSeq + 1) {
            // A ball was missed: fill the gap from the database first
            socket.pending.push(data);
            void replay(socket);
            return;
        }

        socket.lastSeq = data.seq;
    }

    socket.send(frame);
}

function deliver(data) {
    const matchId = data.matchId || data.ball?.matchId;
    if (data.type === "ball") noteSeq(matchId, data.seq);
    if (!wss) return;

    const frame = JSON.stringify(data);
    for (const socket of wss.clients) {
        if (socket.matchId === matchId) send(socket, data, frame);
    }
}

bus.subscribe(deliver);

const broadcast = data => bus.publish(data);

function catchUp(matchId, seq) {
    if (seq <= (latestSeq.get(matchId) ?? 0)) return;

    setTimeout(() => {
        if (seq <= (latestSeq.get(matchId) ?? 0) || !wss) return;
        noteSeq(matchId, seq);
        for (const socket of wss.clients) {
            if (socket.matchId === matchId && !socket.replaying) {
                void replay(socket);
            }
        }
    }, 300);
}

function allowedOrigin(req) {
    const origin = req.headers.origin;
    if (!origin) return true;

    try {
        if (new URL(origin).host === req.headers.host) return true;
    } catch {
        return false;
    }
    return config.clientUrls.includes(origin);
}

// Render's proxy doesn't pass on our close code and leaves the fan hanging, so
// say why in a message first, and don't wait long for the close to finish
function refuse(socket, code, message) {
    if (socket.readyState !== WebSocket.OPEN) return;

    socket.send(JSON.stringify({ type: "refused", code, message }));
    socket.close(code, message);

    const timer = setTimeout(() => socket.terminate(), CLOSE_GRACE_MS);
    socket.once("close", () => clearTimeout(timer));
}

async function connect(socket, req) {
    socket.pending = [];
    socket.replaying = true;
    socket.isAlive = true;

    socket.on("error", () => socket.terminate());
    socket.on("pong", () => { socket.isAlive = true; });

    const ip = clientIp(req);
    const open = (socketsPerIp.get(ip) || 0) + 1;
    socketsPerIp.set(ip, open);
    socket.on("close", () => {
        const left = socketsPerIp.get(ip) - 1;
        if (left > 0) socketsPerIp.set(ip, left);
        else socketsPerIp.delete(ip);
    });

    if (open > MAX_SOCKETS_PER_IP) {
        return refuse(socket, 1013, "Too many connections");
    }

    const params = new URL(req.url, "http://localhost").searchParams;
    const matchId = params.get("matchId");
    const since = params.has("since") ? Number(params.get("since")) : null;

    if (!matchId || matchId.length > 64 ||
        (since !== null && (!Number.isSafeInteger(since) || since < 0))) {
        return refuse(socket, 1008, "Invalid parameters");
    }

    // Set before the first query so no live ball is missed
    socket.matchId = matchId;

    try {
        const match = await prisma.match.findUnique({
            where: { id: matchId }
        });
        if (!match) return refuse(socket, 1008, "Match not found");

        noteSeq(matchId, match.seq);
        socket.lastSeq = Math.min(since ?? match.seq, match.seq);

        await replay(socket);

        const current = await prisma.match.findUnique({
            where: { id: matchId }
        });
        send(socket, { type: "match", matchId, match: current });
    } catch (error) {
        log.error("socket setup failed", { error: error.message });
        refuse(socket, 1011, "Replay failed");
    }
}

function setupWebSocket(server) {
    wss = new WebSocketServer({
        server,
        path: "/ws",
        maxPayload: 1024,
        perMessageDeflate: false,
        verifyClient: ({ req }) => allowedOrigin(req)
    });

    wss.on("connection", connect);

    heartbeat = setInterval(() => {
        for (const socket of wss.clients) {
            if (!socket.isAlive) {
                socket.terminate();
                continue;
            }
            socket.isAlive = false;
            socket.ping();
        }

        if (wss.clients.size) {
            bus.getRedis()?.set("krikbuzz:watching", "1", "EX", 40)
                .catch(() => {});
        }
    }, 15000);
}

const localViewers = () => wss?.clients.size ?? 0;

async function hasViewers() {
    if (wss?.clients.size) return true;
    const redis = bus.getRedis();
    if (!redis) return false;
    return Boolean(await redis.exists("krikbuzz:watching").catch(() => 0));
}

function closeWebSocket() {
    clearInterval(heartbeat);
    for (const socket of wss?.clients || []) {
        socket.close(1001, "Server restarting");
    }
    wss?.close();
}

module.exports = {
    setupWebSocket, closeWebSocket, broadcast, catchUp, hasViewers,
    localViewers
};
