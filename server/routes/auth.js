const express = require("express");
const bcrypt = require("bcrypt");
const { z } = require("zod");

const prisma = require("../db");
const requireAdmin = require("../middleware/admin");
const authenticate = require("../middleware/auth");
const validate = require("../middleware/validate");
const { rateLimit, hit, clear, reject, byIp } = require("../middleware/rateLimit");
const { signToken } = require("../tokens");
const { isAbusive } = require("../moderation");

const router = express.Router();

const COST = 12;
const MINUTE = 60 * 1000;

// Keeps response time the same for unknown emails
const DUMMY_HASH = bcrypt.hashSync("nobody-has-this-password", COST);

const email = z.string({ error: "Enter your email" })
    .trim().toLowerCase().max(254)
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email");

const signupSchema = z.object({
    name: z.string({ error: "Enter your name" })
        .transform(name => name.replace(/[\p{C}\s]+/gu, " ").trim())
        .pipe(z.string()
            .min(1, "Enter your name")
            .max(40, "Name must be 40 characters or fewer"))
        .refine(name => !isAbusive(name), "Please choose a different name"),
    email,
    password: z.string({ error: "Enter a password" })
        .min(8, "Password must be at least 8 characters")
        // bcrypt ignores everything past 72 bytes
        .refine(p => Buffer.byteLength(p, "utf8") <= 72, "Password is too long")
});

const loginSchema = z.object({
    email,
    password: z.string({ error: "Enter your password" }).min(1).max(200)
});

const publicUser = user => ({
    id: user.id, name: user.name, email: user.email, role: user.role
});

router.post(
    "/signup",
    rateLimit({ name: "signup", limit: 100, windowMs: 15 * MINUTE }),
    validate(signupSchema, "Invalid signup details"),
    async (req, res) => {
        const { name, email, password } = req.body;
        const passwordHash = await bcrypt.hash(password, COST);

        try {
            const user = await prisma.user.create({
                data: { name, email, passwordHash }
            });

            res.status(201).json({
                token: signToken(user), user: publicUser(user)
            });
        } catch (error) {
            if (error.code !== "P2002") throw error;
            res.status(409).json({ message: "Email already registered" });
        }
    }
);

router.post(
    "/login",
    validate(loginSchema, "Invalid login details"),
    async (req, res) => {
        const { email, password } = req.body;
        const ip = byIp(req);
        const window = 15 * MINUTE;
        const buckets = [
            [`login:${ip}:${email}`, 10],
            [`login-ip:${ip}`, 300]
        ];

        // Count before checking, so parallel guesses can't slip through
        for (const [key, limit] of buckets) {
            const wait = await hit(key, limit, window);
            if (wait > 0) {
                return reject(res, wait, "Too many attempts. Try again later.");
            }
        }

        const user = await prisma.user.findUnique({ where: { email } });
        const match = await bcrypt.compare(
            password, user?.passwordHash || DUMMY_HASH
        );

        if (!user || !match) {
            return res.status(401).json({
                message: "Invalid email or password"
            });
        }

        await clear(buckets[0][0]);

        res.json({ token: signToken(user), user: publicUser(user) });
    }
);

router.post("/logout", authenticate, async (req, res) => {
    await prisma.user.update({
        where: { id: req.user.userId },
        data: { tokenVersion: { increment: 1 } }
    });
    res.status(204).end();
});

router.get("/me", authenticate, (req, res) => {
    res.json({ user: publicUser(req.user) });
});

router.get("/admin", authenticate, requireAdmin, (req, res) => {
    res.json({ message: "Welcome Admin" });
});

module.exports = router;
