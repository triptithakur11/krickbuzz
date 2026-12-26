const prisma = require("./db");
const { broadcast } = require("./websocket");
const { settlePredictions } = require("./predictions");
const { commentary } = require("./ai");

let running = false;
let busy = false;

async function initializeMatch() {
    await prisma.match.upsert({
        where: { id: "demo" },
        update: {},
        create: {
            id: "demo",
            team1: "India",
            team2: "Australia",
            status: "live"
        }
    });
}

function generateOutcome() {
    const outcomes = [
        { outcome: "DOT", runs: 0 },
        { outcome: "SINGLE", runs: 1 },
        { outcome: "DOUBLE", runs: 2 },
        { outcome: "FOUR", runs: 4 },
        { outcome: "SIX", runs: 6 },
        { outcome: "WICKET", runs: 0, isWicket: true },
        { outcome: "WIDE", runs: 1, isLegal: false },
        { outcome: "NO_BALL", runs: 1, isLegal: false }
    ];

    return {
        isWicket: false,
        isLegal: true,
        ...outcomes[Math.floor(Math.random() * outcomes.length)]
    };
}

async function generateCommentary(ball) {
    let text;

    try {
        text = await commentary(ball);
    } catch {
        text = `${ball.outcome} — ${ball.runs} runs.`;
    }

    try {
        const updated = await prisma.ball.update({
            where: { id: ball.id },
            data: {
                commentary: text || `${ball.outcome} — ${ball.runs} runs.`
            }
        });

        broadcast({
            type: "commentary",
            matchId: ball.matchId,
            seq: ball.seq,
            commentary: updated.commentary
        });

    } catch (error) {
        console.error(error.message);
    }
}

async function simulateBall() {
    if (busy) return null;

    busy = true;

    try {
        const result = await prisma.$transaction(async tx => {
            let match = await tx.match.findUnique({
                where: { id: "demo" }
            });

            if (!match) return null;

            if (match.legalBalls >= 120 || match.wickets >= 10) {
                match = await tx.match.update({
                    where: { id: "demo" },
                    data: {
                        runs: 0,
                        wickets: 0,
                        legalBalls: 0,
                        innings: { increment: 1 }
                    }
                });
            }

            const outcome = generateOutcome();

            const ball = await tx.ball.create({
                data: {
                    matchId: match.id,
                    seq: match.seq + 1,
                    innings: match.innings,
                    over: Math.floor(match.legalBalls / 6),
                    ball: (match.legalBalls % 6) + 1,
                    ...outcome
                }
            });

            const updatedMatch = await tx.match.update({
                where: { id: match.id },
                data: {
                    runs: { increment: outcome.runs },
                    wickets: {
                        increment: outcome.isWicket ? 1 : 0
                    },
                    legalBalls: {
                        increment: outcome.isLegal ? 1 : 0
                    },
                    seq: { increment: 1 }
                }
            });

            const overCompleted =
                outcome.isLegal &&
                updatedMatch.legalBalls % 6 === 0;

            const inningsCompleted =
                updatedMatch.wickets >= 10 ||
                updatedMatch.legalBalls >= 120;

            if (overCompleted || inningsCompleted) {
                await settlePredictions(
                    tx,
                    match.id,
                    ball.innings,
                    ball.over
                );
            }

            return { ball, match: updatedMatch };

        }, {
            isolationLevel: "Serializable"
        });

        if (result) {
            broadcast({
                type: "ball",
                seq: result.ball.seq,
                ball: result.ball,
                match: result.match
            });

            void generateCommentary(result.ball);
        }

        return result;

    } finally {
        busy = false;
    }
}

function startSimulator() {
    if (running) return;

    running = true;

    async function tick() {
        const start = Date.now();

        try {
            await simulateBall();
        } catch (error) {
            console.error(error.message);
        }

        setTimeout(
            tick,
            Math.max(0, 3000 - (Date.now() - start))
        );
    }

    tick();
}

module.exports = {
    initializeMatch,
    simulateBall,
    startSimulator
};