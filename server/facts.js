// The AI only picks fact ids; it never writes the numbers itself
const { topScorer, bestBowler } = require("./stats");

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const slug = name => name.toLowerCase().replace(/[^a-z]+/g, "_");

function batterLine(b) {
    if (!b.balls && !b.out) return `${b.name} is in but yet to face a ball.`;
    const hits = [
        b.fours && plural(b.fours, "four"),
        b.sixes && (b.sixes === 1 ? "1 six" : `${b.sixes} sixes`)
    ].filter(Boolean).join(" and ");

    return `${b.name} ${b.out ? "made" : "has"} ${b.runs} off ` +
        `${plural(b.balls, "ball")}${hits ? ` with ${hits}` : ""} ` +
        `(strike rate ${b.strikeRate}), ${b.out ? b.dismissal : "not out"}.`;
}

const bowlerLine = b =>
    `${b.name} has ${b.wickets}/${b.runs} from ${b.overs} overs, ` +
    `economy ${b.economy}, with ${plural(b.dots, "dot ball")}` +
    `${b.maidens ? ` and ${plural(b.maidens, "maiden")}` : ""}.`;

function inningsFacts(innings, live) {
    const id = name => `i${innings.inningsOfMatch}_${name}`;
    const facts = [];
    const add = (name, text) => facts.push({ id: id(name), text });
    const { team } = innings;

    add("score", `${team} ${live ? "are" : "finished on"} ` +
        `${innings.runs}/${innings.wickets} ${live ? "after" : "in"} ` +
        `${innings.overs} overs.`);
    add("run_rate", `${team}'s run rate ${live ? "is" : "was"} ` +
        `${innings.runRate} an over.`);
    add("boundaries", `${team} have hit ${plural(innings.fours, "four")} and ` +
        `${innings.sixes === 1 ? "1 six" : `${innings.sixes} sixes`}.`);
    add("extras", `${team} have received ${plural(innings.extras.total, "extra")}: ` +
        `${plural(innings.extras.wides, "wide")} and ` +
        `${plural(innings.extras.noBalls, "no-ball")}.`);
    add("dots", `${team} have played out ${plural(innings.dots, "dot ball")}.`);

    const top = topScorer(innings);
    if (top) add("top_scorer", `${team}'s top scorer is ${batterLine(top)
        .replace(`${top.name} ${top.out ? "made" : "has"}`, `${top.name} with`)}`);

    const best = bestBowler(innings);
    if (best) add("best_bowler", `${innings.bowlingTeam}'s best bowler is ` +
        bowlerLine(best).replace(`${best.name} has`, `${best.name} with`));

    if (innings.partnerships.length) {
        const stand = [...innings.partnerships].sort((a, b) => b.runs - a.runs)[0];
        add("best_partnership", `${team}'s biggest stand is ${stand.runs} off ` +
            `${plural(stand.balls, "ball")} between ${stand.batters.join(" and ")}.`);
        const now = innings.partnerships.at(-1);
        if (live && now.unbroken) {
            add("current_partnership", `The current stand is ${now.runs} off ` +
                `${plural(now.balls, "ball")} between ${now.batters.join(" and ")}.`);
        }
    }

    const full = innings.overTotals.filter(o => o.legalBalls === 6);
    if (full.length) {
        const big = [...full].sort((a, b) => b.runs - a.runs)[0];
        add("best_over", `${team}'s biggest over was over ${big.over + 1}, ` +
            `${plural(big.runs, "run")} off ${big.bowler}.`);
        const last = full.at(-1);
        add("last_over", `The last completed over${live ? "" : ` of ${team}'s innings`} ` +
            `was over ${last.over + 1} from ${last.bowler}: ` +
            `${plural(last.runs, "run")}` +
            `${last.wickets ? ` and ${plural(last.wickets, "wicket")}` : ""}.`);
    }

    const lastWicket = innings.fallOfWickets.at(-1);
    add("last_wicket", lastWicket
        ? `The last ${team} wicket was ${lastWicket.batter}, out at ` +
          `${lastWicket.runs}/${lastWicket.wicket} in over ${lastWicket.over}.`
        : `${team} haven't lost a wicket.`);

    for (const b of innings.batting) add(`bat_${slug(b.name)}`, batterLine(b));
    for (const b of innings.bowling) add(`bowl_${slug(b.name)}`, bowlerLine(b));

    return facts;
}

function buildFacts({ match, innings, chase }) {
    const live = innings.at(-1);
    const facts = innings.flatMap(i => inningsFacts(i, i === live && !match.result));
    const add = (id, text) => facts.push({ id, text });

    add("teams", `${match.team1} are playing ${match.team2} in a simulated T20.`);

    if (match.result) {
        add("result", `${match.result}.`);
    } else {
        if (match.striker && match.wickets < 10) {
            add("at_the_crease", `${match.striker} is on strike with ` +
                `${match.nonStriker} at the other end.`);
            add("bowling_now", `${match.bowler} is the current bowler.`);
        }
        const left = 120 - match.legalBalls;
        add("balls_left", `${plural(left, "ball")} left in this innings.`);
    }

    if (chase) {
        add("target", `${live.team}'s target is ${chase.target}.`);
        if (!match.result && chase.ballsLeft) {
            add("needed", `${live.team} need ${plural(chase.runsNeeded, "run")} ` +
                `off ${plural(chase.ballsLeft, "ball")}, at ` +
                `${chase.requiredRate} an over.`);
        }
    } else {
        add("target", `There's no target yet: ${live.team} are batting first.`);
    }

    return facts;
}

module.exports = { buildFacts, batterLine, bowlerLine, slug };
