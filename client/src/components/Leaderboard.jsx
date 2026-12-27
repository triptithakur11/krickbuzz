export default function Leaderboard({ leaderboard, me, userId, error, onRetry }) {
    const listed = leaderboard?.some(row => row.userId === userId);

    return (
        <section className="leaderboard" aria-labelledby="leaderboard-title">
            <h2 id="leaderboard-title">Leaderboard</h2>

            {!leaderboard && !error && (
                <div className="skeleton-rows" aria-label="Loading leaderboard" role="status">
                    <i /><i /><i />
                </div>
            )}

            {!leaderboard && error && (
                <p className="error" role="alert">
                    {error}{" "}
                    <button type="button" className="link" onClick={onRetry}>Try again</button>
                </p>
            )}

            {leaderboard?.length === 0 && (
                <p className="empty">Nobody has scored yet. Predict an over and you could be first.</p>
            )}

            {leaderboard?.length > 0 && (
                <table>
                    <thead>
                        <tr>
                            <th scope="col">Rank</th>
                            <th scope="col">Fan</th>
                            <th scope="col">Correct</th>
                            <th scope="col">Points</th>
                        </tr>
                    </thead>
                    <tbody>
                        {[...leaderboard.slice(0, 10), ...(me && !listed ? [me] : [])].map(row => (
                            <tr key={row.userId} className={row.userId === userId ? "me" : ""}>
                                <td>{row.rank}</td>
                                <th scope="row">
                                    {row.name}{row.userId === userId && <small> you</small>}
                                </th>
                                <td>{row.correct}/{row.played}</td>
                                <td className="strong">{row.points}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
        </section>
    );
}
