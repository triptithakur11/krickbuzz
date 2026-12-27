const BUCKETS = ["0-5", "6-10", "11+"];

function getBucket(runs) {
    if (runs <= 5) return "0-5";
    if (runs <= 10) return "6-10";
    return "11+";
}

function calculatePoints(predicted, actual) {
    const diff = Math.abs(
        BUCKETS.indexOf(predicted) - BUCKETS.indexOf(actual)
    );

    if (diff === 0) return 10;
    if (diff === 1) return 3;
    return 0;
}

// Runs in the same transaction as the ball that ends the over
async function settlePredictions(tx, matchId, innings, over) {
    const result = await tx.ball.aggregate({
        where: { matchId, innings, over },
        _sum: { runs: true }
    });

    const actual = getBucket(result._sum.runs ?? 0);

    for (const bucket of BUCKETS) {
        await tx.prediction.updateMany({
            where: { matchId, innings, over, bucket, settled: false },
            data: { points: calculatePoints(bucket, actual), settled: true }
        });
    }
}

async function voidPredictions(tx, matchId, innings) {
    await tx.prediction.updateMany({
        where: { matchId, innings: { lte: innings }, settled: false },
        data: { settled: true, void: true }
    });
}

async function getLeaderboard(prisma, matchId, userId = null) {
    const rows = await prisma.$queryRaw`
        SELECT * FROM (
            SELECT p."userId", u."name",
                   SUM(p."points")::int AS "points",
                   COUNT(*)::int AS "played",
                   COUNT(*) FILTER (WHERE p."points" = 10)::int AS "correct",
                   RANK() OVER (ORDER BY SUM(p."points") DESC)::int AS "rank",
                   ROW_NUMBER() OVER (
                       ORDER BY SUM(p."points") DESC, MIN(p."createdAt")
                   )::int AS "position"
            FROM "Prediction" p JOIN "User" u ON u."id" = p."userId"
            WHERE p."matchId" = ${matchId} AND p."settled" AND NOT p."void"
            GROUP BY p."userId", u."name"
        ) ranked
        WHERE "position" <= 50 OR "userId" = ${userId}
        ORDER BY "position"`;

    const clean = ({ position, ...row }) => row;

    return {
        leaderboard: rows.filter(r => r.position <= 50).map(clean),
        me: rows.filter(r => r.userId === userId).map(clean)[0] || null
    };
}

module.exports = {
    BUCKETS, getBucket, calculatePoints,
    settlePredictions, voidPredictions, getLeaderboard
};
