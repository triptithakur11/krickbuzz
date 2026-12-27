import { useState } from "react";
import { api } from "../services/api";
import useVoice from "../hooks/useVoice";

const SUGGESTIONS = [
    "Who's the top scorer?", "Best bowler so far?",
    "What's the biggest partnership?", "What happened in the last over?"
];

export default function AskMatch({ session, onNeedLogin }) {
    const [question, setQuestion] = useState("");
    const [answers, setAnswers] = useState([]);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    async function ask(text, spoken = false) {
        const asked = text.trim();
        if (!session) return onNeedLogin("Sign in to ask about the match");
        if (!asked || loading) return;

        setLoading(true);
        setError("");

        try {
            const { answer, answered } = await api("/matches/demo/ask", {
                method: "POST", token: session.token, body: { question: asked }
            });
            setAnswers(prev => [
                { id: Date.now(), question: asked, answer, answered }, ...prev
            ].slice(0, 10));
            setQuestion("");
            if (spoken) voice.speak(answer);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }

    const voice = useVoice({
        onText: setQuestion,
        onDone: text => ask(text, true)
    });

    return (
        <section className="ask" aria-labelledby="ask-title">
            <h2 id="ask-title">Ask the match</h2>
            <p className="hint">
                Answers come only from this match's scorecard. If it isn't in there, we'll say so.
            </p>

            <form className="composer" onSubmit={event => {
                event.preventDefault();
                ask(question);
            }}>
                <label className="sr-only" htmlFor="ask-text">Your question</label>
                <input id="ask-text" value={question} maxLength={300}
                    autoComplete="off" enterKeyHint="search"
                    placeholder={voice.listening ? "Listening" : "Who's bowling best?"}
                    onChange={event => setQuestion(event.target.value)} />
                {voice.canListen && (
                    <button type="button" className={`mic ${voice.listening ? "on" : ""}`}
                        aria-pressed={voice.listening}
                        aria-label={voice.listening ? "Stop listening" : "Ask by voice"}
                        onClick={() => session
                            ? voice.listen()
                            : onNeedLogin("Sign in to ask about the match")}>
                        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                            <rect x="9" y="3" width="6" height="11" rx="3" />
                            <path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3" />
                        </svg>
                    </button>
                )}
                <button type="submit" disabled={loading || (session && !question.trim())}>
                    {loading ? "Asking" : "Ask"}
                </button>
            </form>

            {(error || voice.problem) &&
                <p className="error" role="alert">{error || voice.problem}</p>}

            {!answers.length && (
                <ul className="suggestions">
                    {SUGGESTIONS.map(text => (
                        <li key={text}>
                            <button type="button" className="quiet" disabled={loading}
                                onClick={() => ask(text)}>{text}</button>
                        </li>
                    ))}
                </ul>
            )}

            <div aria-live="polite">
                {answers.map(item => (
                    <article className={`answer ${item.answered ? "" : "refused"}`} key={item.id}>
                        <h3>{item.question}</h3>
                        <p>{item.answer}</p>
                        {item.answered && voice.canSpeak && (
                            <button type="button" className="link"
                                onClick={() => voice.speak(item.answer)}>Read aloud</button>
                        )}
                    </article>
                ))}
            </div>
        </section>
    );
}
