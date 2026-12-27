const webpush = require("web-push");
const prisma = require("./db");
const config = require("./config");
const log = require("./logger");

const enabled = Boolean(config.vapidPublic && config.vapidPrivate);

if (enabled) {
    webpush.setVapidDetails(
        config.vapidSubject, config.vapidPublic, config.vapidPrivate
    );
}

// Only known push services, to prevent SSRF
const PUSH_HOSTS = [
    /^fcm\.googleapis\.com$/,
    /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
    /^([a-z0-9-]+\.)*push\.apple\.com$/,
    /^([a-z0-9-]+\.)*notify\.windows\.com$/
];

function isPushEndpoint(value) {
    try {
        const url = new URL(value);
        return url.protocol === "https:" && !url.port &&
            !url.username && !url.password &&
            PUSH_HOSTS.some(host => host.test(url.hostname));
    } catch {
        return false;
    }
}

async function sendAll(payload) {
    const body = JSON.stringify(payload);
    let after;

    for (;;) {
        const subs = await prisma.pushSubscription.findMany({
            orderBy: { id: "asc" },
            take: 100,
            ...(after ? { cursor: { id: after }, skip: 1 } : {})
        });
        if (!subs.length) return;
        after = subs.at(-1).id;

        await Promise.all(subs.map(async sub => {
            try {
                await webpush.sendNotification({
                    endpoint: sub.endpoint,
                    keys: { p256dh: sub.p256dh, auth: sub.auth }
                }, body, {
                    TTL: 60,
                    topic: "wicket",
                    urgency: "high",
                    timeout: 5000
                });
            } catch (error) {
                if (error.statusCode === 404 || error.statusCode === 410) {
                    await prisma.pushSubscription.deleteMany({
                        where: { id: sub.id }
                    });
                } else {
                    log.warn("push failed", { status: error.statusCode });
                }
            }
        }));
    }
}

async function notifyWicket(ball, match) {
    if (!enabled) return;
    try {
        const team = match.innings % 2 === 1 ? match.team1 : match.team2;
        await sendAll({
            title: `Simulated match: ${ball.batter} is out`,
            body: `${ball.commentary.replace(/^OUT! /, "")} ` +
                `${team} ${match.runs}/${match.wickets}.`,
            url: "/"
        });
    } catch (error) {
        log.error("wicket push failed", { error: error.message });
    }
}

module.exports = { enabled, isPushEndpoint, notifyWicket };
