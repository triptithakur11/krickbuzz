export default function Leaderboard({ leaderboard, loading, error }) {
    return (
        <section className="panel">
            <h2>🏆 Leaderboard</h2>

            {loading && <p>Loading rankings...</p>}
            {error && <p className="error">{error}</p>}

            {!loading && !error && !leaderboard.length && (
                <p>No rankings yet. Make your first prediction!</p>
            )}

            {leaderboard.length > 0 && (
                <table>
                    <thead>
                        <tr>
                            <th>Rank</th>
                            <th>Fan</th>
                            <th>Points</th>
                        </tr>
                    </thead>
                    <tbody>
                        {leaderboard.map(user => (
                            <tr key={user.userId}>
                                <td>#{user.rank}</td>
                                <td>{user.name}</td>
                                <td>{user.points}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
        </section>
    );
}