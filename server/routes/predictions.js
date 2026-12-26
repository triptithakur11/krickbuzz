const express = require("express");
const prisma = require("../db");
const authenticate = require("../middleware/auth");

const router = express.Router();

router.post("/:id/predictions", authenticate, async (req, res) => {
    try {
        const matchId = req.params.id;
        const { innings, over, bucket } = req.body;

        if (
            !Number.isInteger(innings) || innings < 1 ||
            !Number.isInteger(over) || over < 0 || over >= 20 ||
            !["0-5", "6-10", "11+"].includes(bucket)
        ) {
            return res.status(400).json({
                message: "Invalid prediction"
            });
        }

        const prediction = await prisma.$transaction(async tx => {
            const match = await tx.match.findUnique({
                where: { id: matchId }
            });

            if (!match) throw new Error("MATCH_NOT_FOUND");

            const currentOver = Math.floor(match.legalBalls / 6);

            if (
                innings !== match.innings ||
                over < currentOver ||
                match.wickets >= 10
            ) {
                throw new Error("PREDICTION_LOCKED");
            }

            const started = await tx.ball.findFirst({
                where: { matchId, innings, over }
            });

            if (started) throw new Error("PREDICTION_LOCKED");

            return tx.prediction.create({
                data: {
                    userId: req.user.userId,
                    matchId,
                    innings,
                    over,
                    bucket
                }
            });
        }, {
            isolationLevel: "Serializable"
        });

        res.status(201).json(prediction);

    } catch (error) {
        if (error.message === "MATCH_NOT_FOUND")
            return res.status(404).json({ message: "Match not found" });

        if (error.message === "PREDICTION_LOCKED")
            return res.status(409).json({ message: "Prediction locked" });

        if (error.code === "P2002")
            return res.status(409).json({ message: "Already predicted" });

        if (error.code === "P2034")
            return res.status(409).json({ message: "Please retry" });

        res.status(500).json({ message: "Prediction failed" });
    }
});
router.get("/:id/leaderboard", async (req, res) => {
    try {
        const matchId = req.params.id;

        const scores = await prisma.prediction.groupBy({
            by: ["userId"],
            where: {
                matchId,
                settled: true
            },
            _sum: {
                points: true
            },
            orderBy: [
                { _sum: { points: "desc" } },
                { userId: "asc" }
            ]
        });

        const users = await prisma.user.findMany({
            where: {
                id: { in: scores.map(s => s.userId) }
            },
            select: {
                id: true,
                name: true
            }
        });

        const leaderboard = scores.map((score, index) => ({
            rank: index + 1,
            userId: score.userId,
            name: users.find(u => u.id === score.userId)?.name,
            points: score._sum.points ?? 0
        }));

        res.json({ leaderboard });

    } catch (error) {
        res.status(500).json({
            message: "Failed to fetch leaderboard"
        });
    }
});
module.exports = router;