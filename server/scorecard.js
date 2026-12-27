const prisma = require("./db");
const { buildInnings, chase } = require("./stats");

const cache = new Map();

async function build(match) {
    const first = match.innings % 2 === 1 ? match.innings : match.innings - 1;

    const balls = await prisma.ball.findMany({
        where: {
            matchId: match.id,
            innings: { gte: first },
            seq: { lte: match.seq }
        },
        orderBy: { seq: "asc" }
    });

    const numbers = first === match.innings ? [first] : [first, match.innings];

    return {
        match,
        chase: chase(match),
        fromSeq: balls.length ? balls[0].seq - 1 : match.seq,
        innings: numbers.map(n =>
            buildInnings(match, n, balls.filter(b => b.innings === n))
        )
    };
}

async function getScorecard(matchId) {
    const match = await prisma.match.findUnique({ where: { id: matchId } });
    if (!match) return null;

    const hit = cache.get(matchId);
    if (hit && hit.seq === match.seq) return hit.card;

    const card = build(match);
    cache.set(matchId, { seq: match.seq, card });
    card.catch(() => cache.delete(matchId));

    return card;
}

module.exports = { getScorecard };
