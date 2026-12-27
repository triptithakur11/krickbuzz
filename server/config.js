require("dotenv").config({ quiet: true });

const number = (name, fallback) => {
    const value = Number(process.env[name] || fallback);
    if (!Number.isFinite(value)) throw new Error(`${name} must be a number`);
    return value;
};

const config = {
    port: number("PORT", 5000),
    jwtSecret: process.env.JWT_SECRET || "",
    clientUrls: (process.env.CLIENT_URL || "http://localhost:5173")
        .split(",")
        .map(url => url.trim().replace(/\/+$/, ""))
        .filter(Boolean),
    redisUrl: process.env.REDIS_URL || "",

    clientIpHeader: (process.env.CLIENT_IP_HEADER || "").toLowerCase(),
    trustProxyHops: number("TRUST_PROXY_HOPS", 0),

    ballIntervalMs: number("BALL_INTERVAL_MS", 2500),
    idleStopMs: number("IDLE_STOP_MINUTES", 10) * 60 * 1000,

    geminiKey: process.env.GEMINI_API_KEY || "",
    geminiModel: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
    aiPerMinute: number("AI_REQUESTS_PER_MINUTE", 15),

    vapidPublic: process.env.VAPID_PUBLIC_KEY || "",
    vapidPrivate: process.env.VAPID_PRIVATE_KEY || "",
    vapidSubject: process.env.VAPID_SUBJECT || "mailto:admin@example.com"
};

if (config.jwtSecret.length < 32) {
    throw new Error("JWT_SECRET must be set to at least 32 characters");
}

module.exports = config;
