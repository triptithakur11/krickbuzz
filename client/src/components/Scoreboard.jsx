import Ball from "./Ball";

const ordinal = n => (n === 1 ? "1st" : "2nd");

function equation({ match, chase }) {
    if (match.result) return match.result;
    if (!chase) return `${match.team1} batting first`;
    const balls = chase.ballsLeft;
    return `Need ${chase.runsNeeded} from ${balls} ball${balls === 1 ? "" : "s"}`;
}

export default function Scoreboard({ card, balls }) {
    const { match, chase } = card;
    const live = card.innings.at(-1);
    const earlier = card.innings.length > 1 ? card.innings[0] : null;
    const waiting = earlier ? null : live.bowlingTeam;

    const over = balls.at(-1)?.over;
    const thisOver = balls.filter(b =>
        b.innings === match.innings && b.over === over);

    const find = name => live.batting.find(b => b.name === name);
    const crease = match.result
        ? [] : [find(match.striker), find(match.nonStriker)].filter(Boolean);
    const bowler = live.bowling.find(b => b.name === match.bowler);

    return (
        <section className="scoreboard" aria-label="Score">
            <p className="scoreboard-meta">
                <span className="simulated">Simulated match</span>
                Match {live.matchNumber}, {ordinal(live.inningsOfMatch)} innings
            </p>

            <div className="team-row other" data-team={(earlier?.team ?? waiting)}>
                <span className="team-name">{earlier?.team ?? waiting}</span>
                <span className="team-score">
                    {earlier
                        ? <>{earlier.runs}/{earlier.wickets} <small>({earlier.overs})</small></>
                        : <small>Yet to bat</small>}
                </span>
            </div>

            <div className="team-row batting" data-team={live.team}>
                <h1 className="team-name">{live.team}</h1>
                <span className="team-score">
                    {live.runs}<i>/</i>{live.wickets}
                </span>
            </div>

            <div className="scoreboard-line">
                <strong className={chase ? "" : "plain"}>{equation(card)}</strong>
                <dl>
                    <div><dt>Overs</dt><dd>{live.overs}</dd></div>
                    <div><dt>Run rate</dt><dd>{live.runRate}</dd></div>
                    {chase && !match.result && chase.requiredRate && (
                        <div><dt>Required</dt><dd>{chase.requiredRate}</dd></div>
                    )}
                </dl>
            </div>

            {crease.length > 0 && (
                <div className="crease">
                    <ul>
                        {crease.map(b => (
                            <li key={b.name}>
                                <span className={b.name === match.striker ? "on-strike" : ""}>
                                    {b.name}
                                    {b.name === match.striker &&
                                        <span className="sr-only"> (on strike)</span>}
                                </span>
                                <span className="figures">
                                    <b>{b.runs}</b> ({b.balls})
                                </span>
                            </li>
                        ))}
                    </ul>
                    <p>
                        <span>{match.bowler}</span>
                        <span className="figures">
                            <b>{bowler ? `${bowler.wickets}/${bowler.runs}` : "0/0"}</b>{" "}
                            ({bowler?.overs ?? "0.0"})
                        </span>
                    </p>
                </div>
            )}

            {thisOver.length > 0 && (
                <div className="this-over">
                    <span>Over {over + 1}</span>
                    <ol>
                        {thisOver.map(ball => (
                            <li key={ball.seq}><Ball ball={ball} /></li>
                        ))}
                    </ol>
                </div>
            )}
        </section>
    );
}
