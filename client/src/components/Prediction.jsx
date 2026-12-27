import { useState } from "react";
import { api } from "../services/api";

const BUCKETS = ["0-5", "6-10", "11+"];

function nextOver(match) {
    const current = Math.floor(match.legalBalls / 6);
    if (match.result || match.wickets >= 10 || current >= 19) {
        return { innings: match.innings + 1, over: 0 };
    }
    return { innings: match.innings, over: current + 1 };
}

function outcome(prediction) {
    if (!prediction.settled) return "Waiting";
    if (prediction.void) return "Not bowled";
    return `+${prediction.points}`;
}

export default function Prediction({ match, session, predictions, onMade, onNeedLogin }) {
    const [error, setError] = useState("");
    const [saving, setSaving] = useState("");

    const next = nextOver(match);
    const teamBatting = next.innings % 2 === 1 ? match.team1 : match.team2;
    const mine = predictions.find(p =>
        p.innings === next.innings && p.over === next.over);
    const history = predictions.filter(p => p !== mine).slice(0, 5);
    const ballsLeft = next.over === 0 ? null : 6 - (match.legalBalls % 6);

    async function predict(bucket) {
        if (!session) return onNeedLogin("Sign in to predict the next over");

        setSaving(bucket);
        setError("");
        try {
            onMade(await api(`/matches/${match.id}/predictions`, {
                method: "POST", token: session.token, body: { ...next, bucket }
            }));
        } catch (err) {
            setError(err.message);
        } finally {
            setSaving("");
        }
    }

    return (
        <section className="predict" aria-labelledby="predict-title">
            <h2 id="predict-title">
                How many runs in over {next.over + 1}?
            </h2>
            <p className="hint">
                {teamBatting} batting.{" "}
                {ballsLeft
                    ? `Locks in ${ballsLeft} ball${ballsLeft === 1 ? "" : "s"}.`
                    : "Locks when the innings starts."}
            </p>

            <div className="buckets" role="group" aria-labelledby="predict-title">
                {BUCKETS.map(bucket => (
                    <button key={bucket} type="button"
                        aria-pressed={(mine?.bucket ?? saving) === bucket}
                        disabled={Boolean(mine || saving)}
                        onClick={() => predict(bucket)}>
                        <b>{bucket.replace("-", "–")}</b>
                        <span>{mine?.bucket === bucket ? "Your pick" : "runs"}</span>
                    </button>
                ))}
            </div>

            {error
                ? <p className="error" role="alert">{error}</p>
                : <p className="hint">10 points if you're right, 3 if you're one out.</p>}

            {history.length > 0 && (
                <ul className="picks" aria-label="Your recent predictions">
                    {history.map(p => (
                        <li key={p.id}>
                            <span>Over {p.over + 1}</span>
                            <span>{p.bucket.replace("-", "–")} runs</span>
                            <b className={p.points === 10 ? "right" : ""}>{outcome(p)}</b>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
