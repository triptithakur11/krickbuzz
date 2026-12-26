export default function Scoreboard({ match, connected }) {
    const overs = `${Math.floor(match.legalBalls / 6)}.${match.legalBalls % 6}`;

    const runRate = match.legalBalls
        ? (match.runs * 6 / match.legalBalls).toFixed(2)
        : "0.00";

    return (
        <section className="panel scoreboard">
            <div className="score-header">
                <span className="live">● LIVE</span>
                <span>{connected ? "Connected" : "Reconnecting..."}</span>
            </div>

            <h2>{match.team1} vs {match.team2}</h2>

            <div className="score">
                {match.runs}/{match.wickets}
            </div>

            <div className="stats">
                <div>
                    <small>OVERS</small>
                    <strong>{overs}</strong>
                </div>
                <div>
                    <small>RUN RATE</small>
                    <strong>{runRate}</strong>
                </div>
                <div>
                    <small>INNINGS</small>
                    <strong>{match.innings}</strong>
                </div>
            </div>
        </section>
    );
}