import { battingTeam, bowlingTeam, squad } from "./squads.mjs";

const oversText = balls => `${Math.floor(balls / 6)}.${balls % 6}`;
const rate = (runs, balls) =>
    balls ? (runs * 6 / balls).toFixed(2) : "0.00";
const strikeRate = (runs, balls) =>
    balls ? (runs * 100 / balls).toFixed(1) : "0.0";

function dismissalText(ball) {
    if (ball.dismissal === "caught") {
        return `c ${ball.fielder} b ${ball.bowler}`;
    }
    if (ball.dismissal === "lbw") return `lbw b ${ball.bowler}`;
    return `b ${ball.bowler}`;
}

function buildInnings(match, innings, balls) {
    const team = battingTeam(match, innings);
    const batting = new Map();
    const bowling = new Map();
    const overs = new Map();
    const fallOfWickets = [];
    const partnerships = [];

    let runs = 0, wickets = 0, legalBalls = 0, wides = 0, noBalls = 0;
    let dots = 0, fours = 0, sixes = 0;
    let stand = { runs: 0, balls: 0 };

    const batter = name => {
        if (!batting.has(name)) {
            batting.set(name, {
                name, runs: 0, balls: 0, fours: 0, sixes: 0,
                out: false, dismissal: null
            });
        }
        return batting.get(name);
    };

    for (const ball of balls) {
        runs += ball.runs;
        if (ball.isLegal) legalBalls += 1;
        if (ball.outcome === "WIDE") wides += ball.runs;
        if (ball.outcome === "NO_BALL") noBalls += ball.runs;
        if (ball.outcome === "DOT") dots += 1;
        if (ball.outcome === "FOUR") fours += 1;
        if (ball.outcome === "SIX") sixes += 1;

        if (!overs.has(ball.over)) {
            overs.set(ball.over, {
                over: ball.over, runs: 0, wickets: 0,
                bowler: ball.bowler, legalBalls: 0
            });
        }
        const over = overs.get(ball.over);
        over.runs += ball.runs;
        over.legalBalls += ball.isLegal ? 1 : 0;

        stand.runs += ball.runs;
        stand.balls += ball.isLegal ? 1 : 0;

        if (ball.batter) {
            const b = batter(ball.batter);
            if (ball.nonStriker) batter(ball.nonStriker);

            b.runs += ball.batRuns;
            // A no-ball counts as a ball faced, a wide does not
            if (ball.outcome !== "WIDE") b.balls += 1;
            if (ball.outcome === "FOUR") b.fours += 1;
            if (ball.outcome === "SIX") b.sixes += 1;

            if (ball.isWicket) {
                b.out = true;
                b.dismissal = dismissalText(ball);
            }
        }

        if (ball.bowler) {
            if (!bowling.has(ball.bowler)) {
                bowling.set(ball.bowler, {
                    name: ball.bowler, balls: 0, runs: 0, wickets: 0,
                    dots: 0, maidens: 0
                });
            }
            const w = bowling.get(ball.bowler);
            w.runs += ball.runs;
            w.balls += ball.isLegal ? 1 : 0;
            w.wickets += ball.isWicket ? 1 : 0;
            w.dots += ball.outcome === "DOT" || ball.isWicket ? 1 : 0;
        }

        if (ball.isWicket) {
            wickets += 1;
            over.wickets += 1;
            fallOfWickets.push({
                wicket: wickets, runs, batter: ball.batter,
                over: oversText(legalBalls)
            });
            partnerships.push({
                wicket: wickets, runs: stand.runs, balls: stand.balls,
                batters: [ball.batter, ball.nonStriker], unbroken: false
            });
            stand = { runs: 0, balls: 0 };
        }
    }

    for (const over of overs.values()) {
        if (over.legalBalls === 6 && over.runs === 0 && over.bowler) {
            bowling.get(over.bowler).maidens += 1;
        }
    }

    const last = balls.at(-1);
    const current = innings === match.innings;

    if (current && match.striker && wickets < 10) {
        batter(match.striker);
        batter(match.nonStriker);
    }

    if (wickets < 10 && last?.batter && stand.balls) {
        partnerships.push({
            wicket: wickets + 1, runs: stand.runs, balls: stand.balls,
            batters: current
                ? [match.striker, match.nonStriker]
                : [last.batter, last.nonStriker],
            unbroken: true
        });
    }

    return {
        innings,
        matchNumber: Math.ceil(innings / 2),
        inningsOfMatch: innings % 2 === 1 ? 1 : 2,
        team,
        bowlingTeam: bowlingTeam(match, innings),
        runs, wickets, legalBalls,
        overs: oversText(legalBalls),
        runRate: rate(runs, legalBalls),
        batting: [...batting.values()].map(b => ({
            ...b, strikeRate: strikeRate(b.runs, b.balls)
        })),
        yetToBat: squad(team).filter(name => !batting.has(name)),
        bowling: [...bowling.values()].map(w => ({
            ...w, overs: oversText(w.balls), economy: rate(w.runs, w.balls)
        })),
        extras: { wides, noBalls, total: wides + noBalls },
        fallOfWickets, partnerships,
        overTotals: [...overs.values()],
        dots, fours, sixes
    };
}

function chase(match) {
    if (match.target == null) return null;

    const ballsLeft = 120 - match.legalBalls;
    const runsNeeded = Math.max(0, match.target - match.runs);

    return {
        target: match.target, runsNeeded, ballsLeft,
        requiredRate: ballsLeft ? (runsNeeded * 6 / ballsLeft).toFixed(2) : null
    };
}

const topScorer = innings => [...innings.batting]
    .filter(b => b.balls > 0)
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0] || null;

const bestBowler = innings => [...innings.bowling]
    .filter(b => b.balls > 0)
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0] || null;

export {
    buildInnings, chase, topScorer, bestBowler, oversText, rate
};
