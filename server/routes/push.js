const express = require("express");
const { z } = require("zod");

const prisma = require("../db");
const config = require("../config");
const push = require("../push");
const authenticate = require("../middleware/auth");
const validate = require("../middleware/validate");
const { rateLimit, byUser } = require("../middleware/rateLimit");

const router = express.Router();
const MAX_DEVICES = 5;

const endpoint = z.string().max(1000)
    .refine(push.isPushEndpoint, "Unsupported push service");

const subscribeSchema = z.object({
    endpoint,
    keys: z.object({
        p256dh: z.string().regex(/^[\w-]{80,100}=*$/),
        auth: z.string().regex(/^[\w-]{16,40}=*$/)
    })
});

const limit = rateLimit({
    name: "push", limit: 10, windowMs: 60000, key: byUser
});

router.get("/key", (req, res) => {
    res.json({ key: push.enabled ? config.vapidPublic : null });
});

router.post(
    "/subscribe", authenticate, limit,
    validate(subscribeSchema, "Invalid subscription"),
    async (req, res) => {
        if (!push.enabled) {
            return res.status(503).json({
                message: "Notifications aren't set up on this server"
            });
        }

        const { endpoint, keys } = req.body;
        const data = { userId: req.user.userId, endpoint, ...keys };

        await prisma.pushSubscription.upsert({
            where: { endpoint }, update: data, create: data
        });

        const extra = await prisma.pushSubscription.findMany({
            where: { userId: req.user.userId },
            orderBy: { createdAt: "desc" },
            skip: MAX_DEVICES,
            select: { id: true }
        });
        await prisma.pushSubscription.deleteMany({
            where: { id: { in: extra.map(s => s.id) } }
        });

        res.status(201).json({ subscribed: true });
    }
);

router.delete(
    "/subscribe", authenticate, limit,
    validate(z.object({ endpoint }), "Invalid subscription"),
    async (req, res) => {
        await prisma.pushSubscription.deleteMany({
            where: { endpoint: req.body.endpoint, userId: req.user.userId }
        });
        res.status(204).end();
    }
);

module.exports = router;
