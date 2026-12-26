require("dotenv").config();

const express = require("express");
const cors = require("cors");
const http = require("http");

const prisma = require("./db");
const authRoutes = require("./routes/auth");
const predictionRoutes = require("./routes/predictions");
const chatRoutes = require("./routes/chat");
const askRoutes = require("./routes/ask");

const authenticate = require("./middleware/auth");
const admin = require("./middleware/admin");

const { setupWebSocket } = require("./websocket");

const {
    initializeMatch,
    simulateBall,
    startSimulator
} = require("./simulator");

const app = express();

app.use(cors({
    origin: (process.env.CLIENT_URL || "http://localhost:5173")
        .split(",")
        .map(url => url.trim().replace(/\/+$/, ""))
}));

app.use(express.json({ limit: "20kb" }));

app.use("/api/auth", authRoutes);
app.use("/api/matches", predictionRoutes);
app.use("/api/matches", chatRoutes);
app.use("/api/matches", askRoutes);

app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
});

app.get("/api/matches", async (req, res) => {
    try {
        const matches = await prisma.match.findMany();
        res.json(matches);
    } catch {
        res.status(500).json({
            message: "Unable to load matches"
        });
    }
});

app.get("/api/matches/:id/balls", async (req, res) => {
    try {
        const since = Number(req.query.since ?? 0);

        if (!Number.isSafeInteger(since) || since < 0) {
            return res.status(400).json({
                message: "Invalid sequence"
            });
        }

        const balls = await prisma.ball.findMany({
            where: {
                matchId: req.params.id,
                seq: { gt: since }
            },
            orderBy: { seq: "asc" }
        });

        res.json({ balls });

    } catch {
        res.status(500).json({
            message: "Unable to load deliveries"
        });
    }
});

app.post(
    "/api/matches/:id/simulate",
    authenticate,
    admin,
    async (req, res) => {
        try {
            if (req.params.id !== "demo") {
                return res.status(404).json({
                    message: "Match not found"
                });
            }

            const result = await simulateBall();

            if (!result) {
                return res.status(409).json({
                    message: "Simulator busy"
                });
            }

            res.json(result);

        } catch {
            res.status(500).json({
                message: "Simulation failed"
            });
        }
    }
);

const server = http.createServer(app);

setupWebSocket(server);

async function startServer() {
    await initializeMatch();

    const port = process.env.PORT || 5000;

    server.listen(port, () => {
        console.log(`Server running on port ${port}`);
        startSimulator();
    });
}

startServer().catch(console.error);