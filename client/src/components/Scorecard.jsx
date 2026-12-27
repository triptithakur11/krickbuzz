import { useState } from "react";

const ordered = innings => [...innings].reverse();

export default function Scorecard({ card }) {
    const [picked, setPicked] = useState(null);
    const innings = card.innings.find(i => i.innings === picked) ||
        card.innings.at(-1);

    return (
        <section className="scorecard" aria-label="Scorecard">
            {card.innings.length > 1 && (
                <div className="segmented" role="group" aria-label="Innings">
                    {ordered(card.innings).map(i => (
                        <button key={i.innings} type="button"
                            aria-pressed={i === innings}
                            onClick={() => setPicked(i.innings)}>
                            {i.team} {i.runs}/{i.wickets}
                        </button>
                    ))}
                </div>
            )}

            <table>
                <caption>{innings.team} batting</caption>
                <thead>
                    <tr>
                        <th scope="col">Batter</th>
                        <th scope="col">R</th>
                        <th scope="col">B</th>
                        <th scope="col">4s</th>
                        <th scope="col">6s</th>
                        <th scope="col"><abbr title="Strike rate">SR</abbr></th>
                    </tr>
                </thead>
                <tbody>
                    {innings.batting.map(b => (
                        <tr key={b.name}>
                            <th scope="row">
                                {b.name}
                                <small className={b.out ? "" : "not-out"}>
                                    {b.out ? b.dismissal : "not out"}
                                </small>
                            </th>
                            <td className="strong">{b.runs}</td>
                            <td>{b.balls}</td>
                            <td>{b.fours}</td>
                            <td>{b.sixes}</td>
                            <td>{b.strikeRate}</td>
                        </tr>
                    ))}
                </tbody>
                <tfoot>
                    <tr>
                        <th scope="row">Extras</th>
                        <td className="strong">{innings.extras.total}</td>
                        <td colSpan={4}>
                            {innings.extras.wides} wd, {innings.extras.noBalls} nb
                        </td>
                    </tr>
                    <tr className="total">
                        <th scope="row">Total</th>
                        <td colSpan={5}>
                            {innings.runs}/{innings.wickets} in {innings.overs} overs
                        </td>
                    </tr>
                </tfoot>
            </table>

            {innings.yetToBat.length > 0 && innings.wickets < 10 && (
                <p className="card-note">
                    <strong>{innings === card.innings.at(-1) && !card.match.result
                        ? "Yet to bat" : "Did not bat"}</strong>{" "}
                    {innings.yetToBat.join(", ")}
                </p>
            )}

            {innings.fallOfWickets.length > 0 && (
                <p className="card-note">
                    <strong>Fall of wickets</strong>{" "}
                    {innings.fallOfWickets.map(w =>
                        `${w.runs}/${w.wicket} (${w.batter}, ${w.over})`
                    ).join(", ")}
                </p>
            )}

            <table>
                <caption>{innings.bowlingTeam} bowling</caption>
                <thead>
                    <tr>
                        <th scope="col">Bowler</th>
                        <th scope="col">O</th>
                        <th scope="col">M</th>
                        <th scope="col">R</th>
                        <th scope="col">W</th>
                        <th scope="col"><abbr title="Economy">Econ</abbr></th>
                    </tr>
                </thead>
                <tbody>
                    {innings.bowling.map(b => (
                        <tr key={b.name}>
                            <th scope="row">{b.name}</th>
                            <td>{b.overs}</td>
                            <td>{b.maidens}</td>
                            <td>{b.runs}</td>
                            <td className="strong">{b.wickets}</td>
                            <td>{b.economy}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </section>
    );
}
