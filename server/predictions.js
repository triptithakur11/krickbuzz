function getBucket(runs) {
    if (runs <= 5) return "0-5";
    if (runs <= 10) return "6-10";
    return "11+";
}

function calculatePoints(predicted, actual) {
    const buckets = ["0-5", "6-10", "11+"];

    const diff = Math.abs(
        buckets.indexOf(predicted) - buckets.indexOf(actual)
    );

    if (diff === 0) return 10;
    if (diff === 1) return 3;
    return 0;
}

async function settlePredictions(tx, matchId, innings, over) {
    const result = await tx.ball.aggregate({
        where: { matchId, innings, over },
        _sum: { runs: true }
    });

    const totalRuns = result._sum.runs ?? 0;
    const actual = getBucket(totalRuns);

    const predictions = await tx.prediction.findMany({
        where: {
            matchId,
            innings,
            over,
            settled: false
        }
    });

    for (const prediction of predictions) {
        await tx.prediction.update({
            where: { id: prediction.id },
            data: {
                points: calculatePoints(prediction.bucket, actual),
                settled: true
            }
        });
    }
}

module.exports = { settlePredictions };