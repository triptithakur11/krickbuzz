const express = require("express");
const prisma = require("../db");
const authenticate = require("../middleware/auth");
const { moderate } = require("../ai");
const { broadcast } = require("../websocket");

const router = express.Router();
const attempts = new Map();

router.get("/:id/chat", async (req, res) => {
    try {
        const messages = await prisma.chatMessage.findMany({
            where: { matchId: req.params.id },
            include: {
                user: {
                    select: { id: true, name: true }
                }
            },
            orderBy: { createdAt: "desc" },
            take: 50
        });

        res.json({ messages: messages.reverse() });

    } catch {
        res.status(500).json({
            message: "Unable to load chat"
        });
    }
});

router.post("/:id/chat", authenticate, async (req, res) => {
    try {
        const { text } = req.body;
        const userId = req.user.userId;
        const matchId = req.params.id;

        if (
            typeof text !== "string" ||
            !text.trim() ||
            text.length > 300
        ) {
            return res.status(400).json({
                message: "Invalid message"
            });
        }

        const now = Date.now();

        for (const [id, times] of attempts) {
            if (times.every(time => now - time >= 10000)) {
                attempts.delete(id);
            }
        }

        const recent = (attempts.get(userId) || [])
            .filter(time => now - time < 10000);

        if (recent.length >= 5) {
            return res.status(429).json({
                message: "Too many messages. Try again shortly."
            });
        }

        recent.push(now);
        attempts.set(userId, recent);

        const match = await prisma.match.findUnique({
            where: { id: matchId }
        });

        if (!match) {
            return res.status(404).json({
                message: "Match not found"
            });
        }

        let safe;

        try {
            safe = await moderate(text.trim());

        } catch (error) {
            if (error.status === 429) {
                res.set(
                    "Retry-After",
                    String(error.retryAfter || 60)
                );

                return res.status(429).json({
                    message: error.message
                });
            }

            return res.status(503).json({
                message: "Moderation temporarily unavailable."
            });
        }

        if (!safe) {
            return res.status(422).json({
                message: "Message rejected by moderation"
            });
        }

        const message = await prisma.chatMessage.create({
            data: {
                userId,
                matchId,
                text: text.trim()
            },
            include: {
                user: {
                    select: { id: true, name: true }
                }
            }
        });

        broadcast({
            type: "chat",
            matchId,
            message
        });

        res.status(201).json({ message });

    } catch (error) {
        console.error(error.message);

        res.status(500).json({
            message: "Unable to send message"
        });
    }
});

module.exports = router;