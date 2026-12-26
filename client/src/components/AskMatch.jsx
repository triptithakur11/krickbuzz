import { useState } from "react";
import { api } from "../services/api";

export default function AskMatch({ matchId, session }) {
    const [question, setQuestion] = useState("");
    const [answer, setAnswer] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    async function ask(e) {
        e.preventDefault();

        if (!session || !question.trim() || loading) return;

        setLoading(true);
        setError("");
        setAnswer("");

        try {
            const data = await api(`/matches/${matchId}/ask`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${session.token}`
                },
                body: JSON.stringify({ question })
            });

            setAnswer(data.answer);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }

    return (
        <section className="panel">
            <h2>✨ Ask the Match</h2>
            <small>AI-powered match insights</small>

            {!session ? (
                <p>Login to ask questions about the match.</p>
            ) : (
                <form onSubmit={ask}>
                    <input
                        value={question}
                        onChange={e => setQuestion(e.target.value)}
                        placeholder="What is the current run rate?"
                        aria-label="Match question"
                        maxLength={500}
                        required
                    />

                    <button disabled={loading}>
                        {loading ? "Thinking..." : "Ask AI"}
                    </button>
                </form>
            )}

            {answer && (
                <div className="ai-answer" aria-live="polite">
                    {answer}
                </div>
            )}

            {error && <p className="error">{error}</p>}
        </section>
    );
}