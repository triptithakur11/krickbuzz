const { WebSocketServer, WebSocket } = require("ws");
const prisma = require("./db");

let wss;

function send(socket, data) {
    if (socket.readyState !== WebSocket.OPEN) return;

    if (data.type === "ball") {
        if (data.seq <= socket.lastSeq) return;
        socket.lastSeq = data.seq;
    }

    socket.send(JSON.stringify(data));
}

function setupWebSocket(server) {
    wss = new WebSocketServer({
        server,
        path: "/ws"
    });

    wss.on("connection", async (socket, req) => {
        socket.on("error", console.error);

        const url = new URL(req.url, "http://localhost");
        const matchId = url.searchParams.get("matchId");
        const since = Number(url.searchParams.get("since") ?? 0);

        if (!matchId || !Number.isSafeInteger(since) || since < 0) {
            return socket.close(1008, "Invalid parameters");
        }

        socket.matchId = matchId;
        socket.lastSeq = since;
        socket.replaying = true;
        socket.pending = [];

        try {
            const balls = await prisma.ball.findMany({
                where: {
                    matchId,
                    seq: { gt: since }
                },
                orderBy: { seq: "asc" }
            });

            for (const ball of balls) {
                send(socket, {
                    type: "ball",
                    seq: ball.seq,
                    ball
                });
            }

            for (const data of socket.pending) {
                send(socket, data);
            }

            socket.pending = [];
            socket.replaying = false;

        } catch (error) {
            console.error(error.message);
            socket.close(1011, "Replay failed");
        }
    });
}

function broadcast(data) {
    if (!wss) return;

    const matchId = data.matchId || data.ball?.matchId;

    wss.clients.forEach(socket => {
        if (socket.readyState !== WebSocket.OPEN) return;
        if (socket.matchId !== matchId) return;

        if (socket.replaying) {
            socket.pending.push(data);
        } else {
            send(socket, data);
        }
    });
}

module.exports = { setupWebSocket, broadcast };