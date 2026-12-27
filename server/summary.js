const prisma = require("./db");
const log = require("./logger");
const { broadcast } = require("./websocket");
const { generateJson } = require("./ai");
const { getScorecard } = require("./scorecard");
const { batterLine, bowlerLine } = require("./facts");
const { hasNumbers, unknownNames } = require("./grounding");

function candidates(innings) {
    const bats = [...innings.batting].sort((a, b) => b.runs - a.runs);
    const bowls = [...innings.bowling]
        .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs);
    const stand = [...innings.partnerships].sort((a, b) => b.runs - a.runs)[0];
    const over = [...innings.overTotals].sort((a, b) => b.runs - a.runs)[0];
    const powerplay = innings.overTotals.filter(o => o.over < 6);

    const list = [
        { id: "top_bat", title: "Top scorer", text: batterLine(bats[0]) },
        { id: "best_bowl", title: "Best bowling", text: bowlerLine(bowls[0]) },
        { id: "stand", title: "Biggest stand", text: stand &&
            `${stand.batters.join(" and ")} put on ${stand.runs} ` +
            `off ${stand.balls} balls.` },
        { id: "big_over", title: "Biggest over", text:
            `Over ${over.over + 1} from ${over.bowler} went for ${over.runs}.` },
        { id: "second_bat", title: "Support act", text: bats[1]?.balls &&
            batterLine(bats[1]) },
        { id: "powerplay", title: "Powerplay", text: powerplay.length === 6 &&
            `${innings.team} made ${powerplay.reduce((n, o) => n + o.runs, 0)} ` +
            `for ${powerplay.reduce((n, o) => n + o.wickets, 0)} ` +
            `in the first 6 overs.` }
    ];

    return list.filter(item => item.text);
}

const INSTRUCTIONS = `You write the innings break note for a cricket app.
The input has the innings score, the result if the match is over, and "moments" (id and text).
Return {"text": string, "highlightIds": [three ids]}.
highlightIds: the three moments that best tell the story, most important first.
text: one or two sentences, at most 40 words, on how the innings went. Use words only: no digits, no number words, no scores. The app shows the numbers separately.
Mention only teams and players named in the three moments you chose. Do not describe shots, the crowd, the weather or what will happen next.`;

function plainText(innings, match) {
    if (match.result) return `${match.result}. That's the end of the match.`;
    return `${innings.team} close on ${innings.runs}/${innings.wickets}. ` +
        `${innings.bowlingTeam} need ${innings.runs + 1} to win.`;
}

async function save(match, innings, data) {
    const summary = await prisma.inningsSummary.upsert({
        where: {
            matchId_innings: { matchId: match.id, innings: innings.innings }
        },
        update: data,
        create: { matchId: match.id, innings: innings.innings, ...data }
    });
    broadcast({ type: "summary", matchId: match.id, summary });
}

const strip = ({ title, text }) => ({ title, text });

async function summariseInnings(match) {
    try {
        const card = await getScorecard(match.id);
        const innings = card.innings.find(i => i.innings === match.innings);
        if (!innings) return;

        const moments = candidates(innings);
        const base = {
            headline: `${innings.team} ${innings.runs}/${innings.wickets} ` +
                `(${innings.overs})`,
            text: plainText(innings, match),
            highlights: moments.slice(0, 3).map(strip),
            writtenBy: "auto"
        };
        await save(match, innings, base);

        const result = await generateJson({
            type: "summary",
            instructions: INSTRUCTIONS,
            input: { score: base.headline, result: match.result, moments },
            timeoutMs: 10000
        });

        const chosen = [...new Set(result.highlightIds)]
            .map(id => moments.find(m => m.id === id))
            .filter(Boolean);
        const text = String(result.text || "").trim();
        const names = [match.team1, match.team2, ...chosen.map(m => m.text)];

        if (chosen.length !== 3 || !text || text.length > 320 ||
            hasNumbers(text) || unknownNames(text, names).length) {
            log.info("kept written summary", { innings: innings.innings });
            return;
        }

        await save(match, innings, {
            ...base,
            text: match.result ? `${match.result}. ${text}` : text,
            highlights: chosen.map(strip),
            writtenBy: "ai"
        });
    } catch (error) {
        log.warn("innings summary fell back", { error: error.message });
    }
}

module.exports = { summariseInnings, candidates };
