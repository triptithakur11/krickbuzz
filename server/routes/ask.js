const express = require("express");
const { z } = require("zod");

const authenticate = require("../middleware/auth");
const validate = require("../middleware/validate");
const { rateLimit, byUser } = require("../middleware/rateLimit");
const { getScorecard } = require("../scorecard");
const { answerQuestion } = require("../ask");

const router = express.Router();

const schema = z.object({
    question: z.string({ error: "Ask a question" })
        .trim().min(1, "Ask a question")
        .max(300, "Keep questions under 300 characters")
});

router.post(
    "/:id/ask",
    authenticate,
    rateLimit({
        name: "ask", limit: 15, windowMs: 60000, key: byUser,
        message: "That's a lot of questions. Give it a minute."
    }),
    validate(schema, "Invalid question"),
    async (req, res) => {
        const card = await getScorecard(req.params.id);
        if (!card) return res.status(404).json({ message: "Match not found" });

        res.json(await answerQuestion(req.body.question, card));
    }
);

module.exports = router;
