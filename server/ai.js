const config = require("./config");
const log = require("./logger");

const requests = [];
let blockedUntil = 0;
let client = null;

const RESERVED = { moderation: 0, ask: 4, summary: 4, commentary: 9 };

const enabled = () => Boolean(config.geminiKey);

function hasBudget(type) {
    const now = Date.now();
    while (requests.length && now - requests[0] >= 60000) requests.shift();

    return now >= blockedUntil &&
        requests.length < config.aiPerMinute - RESERVED[type];
}

async function getClient() {
    if (!client) {
        const { GoogleGenAI } = await import("@google/genai");
        client = new GoogleGenAI({ apiKey: config.geminiKey });
    }
    return client;
}

async function generateJson({ type, instructions, input, timeoutMs = 6000 }) {
    if (!enabled()) throw new Error("AI is not configured");
    if (!hasBudget(type)) throw new Error("AI budget used up");

    requests.push(Date.now());

    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("AI timed out")), timeoutMs);
    });

    try {
        const ai = await getClient();
        const response = await Promise.race([
            ai.models.generateContent({
                model: config.geminiModel,
                contents: JSON.stringify(input),
                config: {
                    systemInstruction: instructions,
                    responseMimeType: "application/json",
                    temperature: type === "moderation" ? 0 : 0.7,
                    abortSignal: AbortSignal.timeout(timeoutMs)
                }
            }),
            timeout
        ]);

        return JSON.parse(response.text);
    } catch (error) {
        if (Number(error.status) === 429) {
            const delay = /"retryDelay"\s*:\s*"([\d.]+)s"/.exec(error.message);
            blockedUntil = Date.now() + (delay ? Number(delay[1]) : 60) * 1000;
        }
        log.warn("ai call failed", {
            type, status: error.status,
            error: String(error.message).slice(0, 160)
        });
        throw error;
    } finally {
        clearTimeout(timer);
    }
}

module.exports = { generateJson, enabled };
