const config = require("./config");

const path = require("path");
const fs = require("fs");
const http = require("http");
const { randomUUID } = require("crypto");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const compression = require("compression");

const prisma = require("./db");
const log = require("./logger");
const authRoutes = require("./routes/auth");
const predictionRoutes = require("./routes/predictions");
const chatRoutes = require("./routes/chat");
const askRoutes = require("./routes/ask");
const pushRoutes = require("./routes/push");

const authenticate = require("./middleware/auth");
const admin = require("./middleware/admin");
const { rateLimit, byUser } = require("./middleware/rateLimit");

const { closeBus, instanceId } = require("./bus");
const { setupWebSocket, closeWebSocket } = require("./websocket");
const { getScorecard } = require("./scorecard");
const {
    MATCH_ID, initializeMatch, simulateBall, noteVisit,
    startSimulator, stopSimulator
} = require("./simulator");

const app = express();
app.disable("x-powered-by");

app.use(helmet({
    contentSecurityPolicy: {
        useDefaults: false,
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'"],
            fontSrc: ["'self'"],
            imgSrc: ["'self'", "data:"],
            connectSrc: ["'self'", req =>
                /^[\w.:-]+$/.test(req.headers.host || "")
                    ? `ws://${req.headers.host} wss://${req.headers.host}`
                    : "'self'"],
            objectSrc: ["'none'"],
            baseUri: ["'none'"],
            formAction: ["'self'"],
            frameAncestors: ["'none'"]
        }
    }
}));

app.use(compression());
app.use(cors({ origin: config.clientUrls }));

app.use((req, res, next) => {
    req.id = randomUUID();
    res.set("X-Request-Id", req.id);
    res.set("X-Instance", instanceId.slice(0, 8));
    next();
});

app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
});

// Below /api/health, so uptime monitors don't count as visitors
app.use("/api", (req, res, next) => {
    noteVisit();
    res.set("Cache-Control", "no-store");
    next();
});
app.use("/api", rateLimit({ name: "api", limit: 1200, windowMs: 60000 }));
app.use(express.json({ limit: "20kb" }));

app.use("/api/auth", authRoutes);
app.use("/api/push", pushRoutes);
app.use("/api/matches", predictionRoutes);
app.use("/api/matches", chatRoutes);
app.use("/api/matches", askRoutes);

app.get("/api/matches", async (req, res) => {
    res.json(await prisma.match.findMany());
});

app.get("/api/matches/:id/balls", async (req, res) => {
    const since = Number(req.query.since ?? 0);

    if (!Number.isSafeInteger(since) || since < 0) {
        return res.status(400).json({ message: "Invalid sequence" });
    }

    const balls = await prisma.ball.findMany({
        where: { matchId: req.params.id, seq: { gt: since } },
        orderBy: { seq: "asc" }
    });

    res.json({ balls });
});

app.get("/api/matches/:id/scorecard", async (req, res) => {
    const card = await getScorecard(req.params.id);
    if (!card) return res.status(404).json({ message: "Match not found" });
    res.json(card);
});

app.get("/api/matches/:id/summaries", async (req, res) => {
    const summaries = await prisma.inningsSummary.findMany({
        where: { matchId: req.params.id },
        orderBy: { innings: "desc" },
        take: 6
    });
    res.json({ summaries });
});

app.post(
    "/api/matches/:id/simulate",
    authenticate,
    admin,
    rateLimit({ name: "simulate", limit: 60, windowMs: 60000, key: byUser }),
    async (req, res) => {
        if (req.params.id !== MATCH_ID) {
            return res.status(404).json({ message: "Match not found" });
        }

        const { ball, match } = await simulateBall({ force: true });
        res.json({ ball, match });
    }
);

app.use("/api", (req, res) => {
    res.status(404).json({ message: "Not found" });
});

const dist = path.join(__dirname, "../client/dist");

if (fs.existsSync(dist)) {
    app.use("/assets", express.static(path.join(dist, "assets"), {
        immutable: true, maxAge: "1y", fallthrough: false
    }));
    app.use(express.static(dist, {
        setHeaders: res => res.set("Cache-Control", "no-cache")
    }));
    app.get("/{*path}", (req, res) => {
        res.set("Cache-Control", "no-cache");
        res.sendFile(path.join(dist, "index.html"));
    });
}

app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);

    const status = error.status || 500;

    if (status >= 500) {
        log.error("request failed", {
            requestId: req.id, method: req.method, path: req.path,
            code: error.code, error: error.message
        });
    }

    if (error.type === "entity.parse.failed") {
        return res.status(400).json({ message: "Request body isn't valid JSON" });
    }
    if (error.type === "entity.too.large") {
        return res.status(413).json({ message: "Request is too large" });
    }

    res.status(status).json({
        message: error.expose && status < 500
            ? error.message
            : "Something went wrong on our side",
        requestId: status >= 500 ? req.id : undefined
    });
});

const server = http.createServer(app);
setupWebSocket(server);
server.on("upgrade", noteVisit);

async function startServer() {
    await initializeMatch();

    server.listen(config.port, () => {
        log.info("server started", { port: config.port, instance: instanceId });
        startSimulator();
    });
}

let stopping = false;

async function stop(signal) {
    if (stopping) return;
    stopping = true;
    log.info("stopping", { signal });

    setTimeout(() => process.exit(1), 8000).unref();
    stopSimulator();
    closeWebSocket();
    await new Promise(resolve => {
        server.close(resolve);
        server.closeIdleConnections();
    });
    closeBus();
    await prisma.$disconnect();
    process.exit(0);
}

process.on("SIGTERM", stop);
process.on("SIGINT", stop);

startServer().catch(error => {
    log.error("could not start", { error: error.message });
    process.exit(1);
});
