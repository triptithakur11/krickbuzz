const prisma = require("./db");
const config = require("./config");
const log = require("./logger");
const { broadcast, catchUp, localViewers } = require("./websocket");
const { playBall } = require("./engine");
const {
    settlePredictions, voidPredictions, getLeaderboard
} = require("./predictions");
const { templateLine, queueCommentary } = require("./commentary");
const { summariseInnings } = require("./summary");
const { notifyWicket } = require("./push");

const MATCH_ID = "demo";
const MATCH_FIELDS = [
    "seq", "innings", "runs", "wickets", "legalBalls",
    "target", "result", "striker", "nonStriker", "bowler"
];

let started = false;
let running = false;
let lastVisit = 0;
let timer;

async function initializeMatch() {
    await prisma.match.upsert({
        where: { id: MATCH_ID },
        update: {},
        create: {
            id: MATCH_ID,
            team1: "India",
            team2: "Australia",
            status: "live"
        }
    });
}

// The row lock means only one instance bowls each ball
async function simulateBall({ force = false } = {}) {
    const result = await prisma.$transaction(async tx => {
        await tx.$queryRaw`
            SELECT 1 FROM "Match" WHERE "id" = ${MATCH_ID} FOR UPDATE`;

        // Read after taking the lock, using the database clock
        const [current] = await tx.$queryRaw`
            SELECT *, clock_timestamp() AT TIME ZONE 'UTC' AS "dbNow"
            FROM "Match" WHERE "id" = ${MATCH_ID}`;

        if (!current) throw new Error("demo match is missing");

        const elapsed = current.lastBallAt
            ? current.dbNow - current.lastBallAt
            : Infinity;

        if (!force && elapsed < config.ballIntervalMs) {
            return {
                seq: current.seq,
                waitMs: config.ballIntervalMs - elapsed
            };
        }

        const played = playBall(current);

        if (played.newInnings) {
            await voidPredictions(tx, MATCH_ID, played.ball.innings - 1);
        }

        const ball = await tx.ball.create({
            data: {
                ...played.ball,
                commentary: templateLine(played.ball),
                commentaryBy: "auto"
            }
        });

        const match = await tx.match.update({
            where: { id: MATCH_ID },
            data: {
                ...Object.fromEntries(
                    MATCH_FIELDS.map(field => [field, played.match[field]])
                ),
                lastBallAt: current.dbNow
            }
        });

        if (played.overCompleted || played.inningsCompleted) {
            await settlePredictions(tx, MATCH_ID, ball.innings, ball.over);
        }
        if (played.inningsCompleted) {
            await voidPredictions(tx, MATCH_ID, ball.innings);
        }

        return { ...played, ball, match };
    }, { maxWait: 5000, timeout: 10000 });

    if (result.ball) {
        broadcast({
            type: "ball",
            seq: result.ball.seq,
            matchId: MATCH_ID,
            ball: result.ball,
            match: result.match
        });
        void afterBall(result);
    } else {
        catchUp(MATCH_ID, result.seq);
    }

    return result;
}

async function afterBall({ ball, match, overCompleted, inningsCompleted }) {
    try {
        queueCommentary(ball);
        if (ball.isWicket) void notifyWicket(ball, match);
        if (inningsCompleted) void summariseInnings(match);

        if (overCompleted || inningsCompleted) {
            const { leaderboard } = await getLeaderboard(prisma, MATCH_ID);
            broadcast({
                type: "leaderboard", matchId: MATCH_ID, leaderboard
            });
        }
    } catch (error) {
        log.error("after-ball work failed", { error: error.message });
    }
}

function isIdle() {
    if (!config.idleStopMs) return false;
    if (localViewers()) lastVisit = Date.now();
    return Date.now() - lastVisit > config.idleStopMs;
}

// The match only runs while someone is using the app. Each server watches its
// own visitors: any server that has some will bowl for everyone.
function noteVisit() {
    lastVisit = Date.now();
    if (started && !running) run();
}

function startSimulator() {
    started = true;
    if (!config.idleStopMs) run();
}

function run() {
    if (running) return;
    running = true;
    log.info("match running");

    async function tick() {
        if (isIdle()) {
            running = false;
            log.info("match paused, nobody is here");
            return;
        }

        const began = Date.now();
        let delay;

        try {
            const { waitMs } = await simulateBall();
            delay = waitMs ?? config.ballIntervalMs - (Date.now() - began) / 2;
        } catch (error) {
            log.error("ball failed", { error: error.message });
            delay = 300;
        }

        if (running) timer = setTimeout(tick, Math.max(5, delay));
    }

    void tick();
}

function stopSimulator() {
    started = false;
    running = false;
    clearTimeout(timer);
}

module.exports = {
    MATCH_ID, initializeMatch, simulateBall, noteVisit,
    startSimulator, stopSimulator
};
