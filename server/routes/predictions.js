const express = require("express");
const { z } = require("zod");

const prisma = require("../db");
const authenticate = require("../middleware/auth");
const { optionalAuth } = require("../middleware/auth");
const validate = require("../middleware/validate");
const { rateLimit, byUser } = require("../middleware/rateLimit");
const { inningsComplete } = require("../engine");
const { BUCKETS, getLeaderboard } = require("../predictions");

const router = express.Router();

const schema = z.object({
    innings: z.int("innings must be a whole number").min(1),
    over: z.int("over must be a whole number").min(0).max(19),
    bucket: z.enum(BUCKETS, "bucket must be 0-5, 6-10 or 11+")
});

const fail = (status, message) => Object.assign(
    new Error(message), { status, expose: true }
);

function isOpen(match, innings, over) {
    const currentOver = Math.floor(match.legalBalls / 6);
    const complete = inningsComplete(match);

    if (innings === match.innings) return !complete && over >= currentOver;

    return innings === match.innings + 1 &&
        over === 0 &&
        (complete || currentOver >= 19);
}

router.post(
    "/:id/predictions",
    authenticate,
    rateLimit({ name: "predict", limit: 30, windowMs: 60000, key: byUser }),
    validate(schema, "Invalid prediction"),
    async (req, res) => {
        const matchId = req.params.id;
        const { innings, over, bucket } = req.body;

        try {
            const prediction = await prisma.$transaction(async tx => {
                // Shared lock: the over can't start between this check and the insert
                await tx.$queryRaw`
                    SELECT 1 FROM "Match" WHERE "id" = ${matchId} FOR SHARE`;

                const match = await tx.match.findUnique({
                    where: { id: matchId }
                });

                if (!match) throw fail(404, "Match not found");
                if (!isOpen(match, innings, over)) {
                    throw fail(409, "Prediction locked");
                }

                const started = await tx.ball.findFirst({
                    where: { matchId, innings, over },
                    select: { id: true }
                });
                if (started) throw fail(409, "Prediction locked");

                return tx.prediction.create({
                    data: {
                        userId: req.user.userId, matchId, innings, over, bucket
                    }
                });
            });

            res.status(201).json(prediction);
        } catch (error) {
            if (error.code === "P2002") {
                return res.status(409).json({ message: "Already predicted" });
            }
            throw error;
        }
    }
);

router.get("/:id/predictions/me", authenticate, async (req, res) => {
    const predictions = await prisma.prediction.findMany({
        where: { userId: req.user.userId, matchId: req.params.id },
        orderBy: [{ innings: "desc" }, { over: "desc" }],
        take: 12
    });

    res.json({ predictions });
});

router.get("/:id/leaderboard", optionalAuth, async (req, res) => {
    res.json(await getLeaderboard(prisma, req.params.id, req.user?.userId));
});

module.exports = router;
