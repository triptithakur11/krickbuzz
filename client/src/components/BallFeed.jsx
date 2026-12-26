export default function BallFeed({ balls }) {
    return (
        <section className="panel">
            <h2>Ball-by-Ball Commentary</h2>

            <div className="ball-feed">
                {!balls.length && <p>Waiting for deliveries...</p>}

                {balls.map(ball => (
                    <article className="ball-row" key={ball.seq}>
                        <span className={`ball-icon ${ball.outcome.toLowerCase()}`}>
                            {ball.isWicket ? "W" :
                                ball.outcome === "WIDE" ? "Wd" :
                                ball.outcome === "NO_BALL" ? "Nb" :
                                ball.runs}
                        </span>

                        <div>
                            <small>
                                Innings {ball.innings} · {ball.over}.{ball.ball}
                            </small>

                            <strong>{ball.outcome.replaceAll("_", " ")}</strong>

                            <p>
                                {ball.commentary || `${ball.runs} runs`}
                            </p>
                        </div>
                    </article>
                ))}
            </div>
        </section>
    );
}