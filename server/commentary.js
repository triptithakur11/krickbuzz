const prisma = require("./db");
const log = require("./logger");
const { generateJson, enabled } = require("./ai");
const { broadcast, hasViewers } = require("./websocket");
const { commentaryIsGrounded } = require("./grounding");

const LINES = {
    DOT: [
        b => `${b.bowler} to ${b.batter}, no run.`,
        b => `Dot ball. ${b.batter} can't get ${b.bowler} away.`,
        b => `Nothing off that one from ${b.bowler}.`,
        b => `${b.batter} keeps it out. No run.`
    ],
    SINGLE: [
        b => `${b.batter} takes a single off ${b.bowler}.`,
        b => `One run to ${b.batter}.`,
        b => `${b.bowler} to ${b.batter}, they pick up one.`
    ],
    DOUBLE: [
        b => `${b.batter} comes back for the second. Two runs.`,
        b => `Good running from ${b.batter} and ${b.nonStriker}, two more.`
    ],
    FOUR: [
        b => `FOUR! ${b.batter} finds the boundary off ${b.bowler}.`,
        b => `Four more to ${b.batter}. ${b.bowler} is made to pay.`
    ],
    SIX: [
        b => `SIX! ${b.batter} clears the rope off ${b.bowler}.`,
        b => `That's huge from ${b.batter}. Six runs!`
    ],
    WIDE: [b => `Wide from ${b.bowler}. One extra.`],
    NO_BALL: [b => `No-ball from ${b.bowler}. One extra, and it'll be bowled again.`]
};

const WICKETS = {
    bowled: b => `OUT! ${b.bowler} bowls ${b.batter}.`,
    lbw: b => `OUT! ${b.batter} is lbw to ${b.bowler}.`,
    caught: b => b.fielder
        ? `OUT! ${b.batter} is caught by ${b.fielder} off ${b.bowler}.`
        : `OUT! ${b.batter} is caught off ${b.bowler}.`
};

function templateLine(ball) {
    if (ball.isWicket) return WICKETS[ball.dismissal](ball);
    const options = LINES[ball.outcome];
    return options[ball.seq % options.length](ball);
}

const INSTRUCTIONS = `You are a lively cricket commentator. The input is a list of deliveries.
Return a JSON array with one {"seq": number, "line": string} for every delivery, in the same order.
Each line is one sentence of at most 20 words, describing only that delivery.
Use only the fields given: who bowled, who batted, the outcome, the runs, how the wicket fell and who took the catch.
We do not record the shot, direction, length, speed, fielding positions, crowd or weather, so never mention them.
Never mention totals, milestones or any number other than the runs off this ball.
For a FOUR say "four" or "boundary". For a SIX say "six". For a WICKET say "wicket", "bowled", "caught" or "lbw" as given. For a WIDE say "wide". For a NO_BALL say "no-ball".
Vary the phrasing between deliveries.`;

const BATCH = 5;
let queue = [];
let working = false;

function queueCommentary(ball) {
    if (!enabled()) return;

    queue.push(ball);
    if (queue.length >= BATCH && !working) void flush();
}

async function flush() {
    working = true;
    const balls = queue.slice(-BATCH);
    queue = [];

    try {
        if (!(await hasViewers())) return;

        const lines = await generateJson({
            type: "commentary",
            instructions: INSTRUCTIONS,
            input: balls.map(b => ({
                seq: b.seq, bowler: b.bowler, batter: b.batter,
                outcome: b.outcome, runs: b.runs,
                dismissal: b.dismissal || undefined,
                caughtBy: b.fielder || undefined
            }))
        });
        if (!Array.isArray(lines)) return;

        for (const ball of balls) {
            const line = lines.find(l => l?.seq === ball.seq)?.line?.trim?.();
            if (!commentaryIsGrounded(line, ball)) continue;

            await prisma.ball.update({
                where: { id: ball.id },
                data: { commentary: line, commentaryBy: "ai" }
            });
            broadcast({
                type: "commentary", matchId: ball.matchId, seq: ball.seq,
                commentary: line, commentaryBy: "ai"
            });
        }
    } catch (error) {
        log.info("kept written commentary", { reason: error.message });
    } finally {
        working = false;
    }
}

module.exports = { templateLine, queueCommentary };
