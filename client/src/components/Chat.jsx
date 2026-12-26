import { useEffect, useState } from "react";
import { api } from "../services/api";

export default function Chat({ matchId, session, liveMessages }) {
    const [history, setHistory] = useState([]);
    const [text, setText] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        let stopped = false;

        async function load() {
            try {
                const data = await api(`/matches/${matchId}/chat`);

                if (!stopped) setHistory(data.messages);
            } catch (err) {
                if (!stopped) setError(err.message);
            }
        }

        load();
        const timer = setInterval(load, 10000);

        return () => {
            stopped = true;
            clearInterval(timer);
        };
    }, [matchId]);

    const messages = [...new Map(
        [...history, ...liveMessages].map(m => [m.id, m])
    ).values()]
        .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
        .slice(-50);

    async function send(e) {
        e.preventDefault();

        if (!session || !text.trim() || loading) return;

        setLoading(true);
        setError("");

        try {
            const data = await api(`/matches/${matchId}/chat`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${session.token}`
                },
                body: JSON.stringify({ text })
            });

            setHistory(prev => [...prev, data.message].slice(-50));
            setText("");
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }

    return (
        <section className="panel">
            <h2>💬 Fan Chat</h2>

            <div className="chat-messages">
                {!messages.length && <p>Start the conversation!</p>}

                {messages.map(message => (
                    <article className="chat-message" key={message.id}>
                        <strong>{message.user.name}</strong>
                        <p>{message.text}</p>
                    </article>
                ))}
            </div>

            {session ? (
                <form onSubmit={send}>
                    <input
                        value={text}
                        onChange={e => setText(e.target.value)}
                        placeholder="Write a message..."
                        aria-label="Chat message"
                        maxLength={300}
                        required
                    />

                    <button disabled={loading}>
                        {loading ? "Sending..." : "Send"}
                    </button>
                </form>
            ) : (
                <p>Login to join the conversation.</p>
            )}

            {error && <p className="error" role="alert">{error}</p>}
        </section>
    );
}