const express = require("express");
const prisma = require("../db");
const authenticate = require("../middleware/auth");
const { askMatch } = require("../ai");

const router = express.Router();

router.post("/:id/ask", authenticate, async (req, res) => {
    try {
        const { question } = req.body;

        if (
            typeof question !== "string" ||
            !question.trim() ||
            question.length > 500
        ) {
            return res.status(400).json({
                message: "Invalid question"
            });
        }

        const match = await prisma.match.findUnique({
            where: { id: req.params.id }
        });

        if (!match) {
            return res.status(404).json({
                message: "Match not found"
            });
        }

        const balls = await prisma.ball.findMany({
            where: {
                matchId: match.id,
                seq: { lte: match.seq }
            },
            orderBy: { seq: "desc" },
            take: 60
        });

        const answer = await askMatch(
            question.trim(),
            match,
            balls.reverse()
        );

        res.json({
            answer: answer || "Information unavailable."
        });

    } catch (error) {
        if (error.status === 429) {
            res.set("Retry-After", String(error.retryAfter || 60));

            return res.status(429).json({
                message: error.message
            });
        }

        console.error(error.message);

        res.status(503).json({
            message: "AI assistant temporarily unavailable."
        });
    }
});

module.exports = router;