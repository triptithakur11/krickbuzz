const express = require("express");
const { z } = require("zod");

const prisma = require("../db");
const authenticate = require("../middleware/auth");
const validate = require("../middleware/validate");
const { rateLimit, byUser } = require("../middleware/rateLimit");
const { moderate } = require("../moderation");
const { broadcast } = require("../websocket");

const router = express.Router();

const include = { user: { select: { id: true, name: true } } };

const schema = z.object({
    text: z.string({ error: "Write a message" })
        .trim().min(1, "Write a message")
        .max(300, "Keep messages under 300 characters")
});

router.get("/:id/chat", async (req, res) => {
    const messages = await prisma.chatMessage.findMany({
        where: { matchId: req.params.id },
        include,
        orderBy: { createdAt: "desc" },
        take: 50
    });

    res.json({ messages: messages.reverse() });
});

router.post(
    "/:id/chat",
    authenticate,
    validate(schema, "Invalid message"),
    rateLimit({
        name: "chat", limit: 5, windowMs: 10000, key: byUser,
        message: "Slow down a little: 5 messages every 10 seconds."
    }),
    async (req, res) => {
        const matchId = req.params.id;
        const { text } = req.body;

        const match = await prisma.match.findUnique({
            where: { id: matchId }, select: { id: true }
        });
        if (!match) return res.status(404).json({ message: "Match not found" });

        const verdict = await moderate(text);

        if (verdict === "block") {
            return res.status(422).json({
                message: "That message wasn't posted. Keep it friendly."
            });
        }
        if (verdict === "unsure") {
            return res.status(503).json({
                message: "We couldn't check that message. Try again shortly."
            });
        }

        const message = await prisma.chatMessage.create({
            data: { userId: req.user.userId, matchId, text }, include
        });

        broadcast({ type: "chat", matchId, message });
        res.status(201).json({ message });
    }
);

module.exports = router;
