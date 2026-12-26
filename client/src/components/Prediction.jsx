import { useState } from "react";
import { api } from "../services/api";

export default function Prediction({ match, session }) {
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const [submitted, setSubmitted] = useState(false);

    const nextOver = Math.floor(match.legalBalls / 6) + 1;

    async function predict(bucket) {
        setLoading(true);
        setError("");

        try {
            await api(`/matches/${match.id}/predictions`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${session.token}`
                },
                body: JSON.stringify({
                    innings: match.innings,
                    over: nextOver,
                    bucket
                })
            });

            setSubmitted(true);
            setMessage(`Prediction locked: ${bucket} runs`);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }

    return (
        <section className="panel">
            <h2>🎯 Predict the Next Over</h2>

            {!session ? (
                <p>Login to make a prediction.</p>
            ) : nextOver >= 20 || match.wickets >= 10 ? (
                <p>Wait for the next innings.</p>
            ) : (
                <>
                    <p>Innings {match.innings} · Over {nextOver + 1}</p>

                    <div className="prediction-options">
                        {["0-5", "6-10", "11+"].map(bucket => (
                            <button
                                key={bucket}
                                disabled={loading || submitted}
                                onClick={() => predict(bucket)}
                            >
                                {bucket} runs
                            </button>
                        ))}
                    </div>

                    <small>Correct: +10 pts · Adjacent: +3 pts</small>
                </>
            )}

            {message && <p className="success">{message}</p>}
            {error && <p className="error">{error}</p>}
        </section>
    );
}