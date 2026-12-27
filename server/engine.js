const { randomInt } = require("crypto");
const { squad, battingTeam, bowlingTeam, bowlerFor } = require("./squads");

const MAX_BALLS = 120;
const MAX_WICKETS = 10;

const OUTCOMES = [
    { weight: 34, outcome: "DOT", runs: 0 },
    { weight: 33, outcome: "SINGLE", runs: 1 },
    { weight: 7, outcome: "DOUBLE", runs: 2 },
    { weight: 11, outcome: "FOUR", runs: 4 },
    { weight: 5, outcome: "SIX", runs: 6 },
    { weight: 5, outcome: "WICKET", runs: 0, isWicket: true },
    { weight: 4, outcome: "WIDE", runs: 1, isLegal: false },
    { weight: 1, outcome: "NO_BALL", runs: 1, isLegal: false }
];

const random = () => randomInt(1_000_000) / 1_000_000;

function generateOutcome(rng = random) {
    let roll = rng() * 100;

    for (const { weight, ...rest } of OUTCOMES) {
        roll -= weight;
        if (roll < 0) return { isWicket: false, isLegal: true, ...rest };
    }

    return { isWicket: false, isLegal: true, outcome: "DOT", runs: 0 };
}

function inningsComplete(match) {
    return match.wickets >= MAX_WICKETS ||
        match.legalBalls >= MAX_BALLS ||
        (match.target != null && match.runs >= match.target);
}

function nextInnings(match) {
    // Older rows have no striker: start a clean match
    const legacy = !match.striker;
    let innings = match.innings + 1;
    if (legacy && innings % 2 === 0) innings += 1;
    if (legacy && match.seq === 0) innings = 1;

    const order = squad(battingTeam(match, innings));

    return {
        innings,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        target: innings % 2 === 0 ? match.runs + 1 : null,
        result: null,
        striker: order[0],
        nonStriker: order[1],
        bowler: bowlerFor(bowlingTeam(match, innings), 0)
    };
}

function resultText(match) {
    if (match.innings % 2 === 1) return null;

    const chasing = battingTeam(match);
    const defending = bowlingTeam(match);

    if (match.runs >= match.target) {
        const left = MAX_WICKETS - match.wickets;
        return `${chasing} won by ${left} wicket${left === 1 ? "" : "s"}`;
    }

    const margin = match.target - 1 - match.runs;
    if (margin === 0) return "Match tied";
    return `${defending} won by ${margin} run${margin === 1 ? "" : "s"}`;
}

function dismissalFor(match, rng) {
    const roll = rng();
    if (roll < 0.25) return { dismissal: "bowled", fielder: null };
    if (roll < 0.4) return { dismissal: "lbw", fielder: null };

    const fielders = squad(bowlingTeam(match)).filter(p => p !== match.bowler);
    return {
        dismissal: "caught",
        fielder: fielders[Math.floor(rng() * fielders.length)]
    };
}

function playBall(current, rng = random) {
    const newInnings = !current.striker || inningsComplete(current);
    const match = newInnings
        ? { ...current, ...nextInnings(current) }
        : { ...current };

    const outcome = generateOutcome(rng);
    const over = Math.floor(match.legalBalls / 6);

    const ball = {
        matchId: match.id,
        seq: match.seq + 1,
        innings: match.innings,
        over,
        ball: (match.legalBalls % 6) + 1,
        ...outcome,
        batter: match.striker,
        nonStriker: match.nonStriker,
        bowler: match.bowler,
        batRuns: outcome.isLegal ? outcome.runs : 0,
        extras: outcome.isLegal ? 0 : outcome.runs,
        dismissal: null,
        fielder: null
    };

    if (outcome.isWicket) Object.assign(ball, dismissalFor(match, rng));

    match.seq = ball.seq;
    match.runs += ball.runs;
    match.wickets += ball.isWicket ? 1 : 0;
    match.legalBalls += ball.isLegal ? 1 : 0;

    if (ball.isWicket) {
        match.striker = squad(battingTeam(match))[match.wickets + 1] ?? ball.batter;
    }

    const overCompleted = ball.isLegal && match.legalBalls % 6 === 0;
    const swap = (ball.batRuns % 2 === 1) !== overCompleted;

    if (swap) {
        [match.striker, match.nonStriker] = [match.nonStriker, match.striker];
    }

    const inningsCompleted = inningsComplete(match);

    if (overCompleted && !inningsCompleted) {
        match.bowler = bowlerFor(bowlingTeam(match), match.legalBalls / 6);
    }

    if (inningsCompleted) match.result = resultText(match);

    return { ball, match, newInnings, overCompleted, inningsCompleted };
}

module.exports = {
    MAX_BALLS, MAX_WICKETS, OUTCOMES,
    generateOutcome, inningsComplete, nextInnings, playBall, resultText
};
