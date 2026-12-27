import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../services/api";

const time = value => new Date(value)
    .toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export default function Chat({ session, liveMessages, connected, onNeedLogin }) {
    const [history, setHistory] = useState(null);
    const [loadError, setLoadError] = useState("");
    const [text, setText] = useState("");
    const [error, setError] = useState("");
    const [sending, setSending] = useState(false);
    const list = useRef(null);
    const atBottom = useRef(true);

    useEffect(() => {
        let stopped = false;
        api("/matches/demo/chat")
            .then(data => {
                if (stopped) return;
                setHistory(data.messages);
                setLoadError("");
            })
            .catch(err => { if (!stopped) setLoadError(err.message); });
        return () => { stopped = true; };
    }, [connected]);

    const messages = useMemo(() => [...new Map(
        [...(history || []), ...liveMessages].map(m => [m.id, m])
    ).values()]
        .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
        .slice(-50), [history, liveMessages]);

    useEffect(() => {
        if (atBottom.current) list.current.scrollTop = list.current.scrollHeight;
    }, [messages]);

    async function send(event) {
        event.preventDefault();
        if (!session) return onNeedLogin("Sign in to join the chat");
        if (!text.trim() || sending) return;

        setSending(true);
        setError("");
        atBottom.current = true;

        try {
            const { message } = await api("/matches/demo/chat", {
                method: "POST", token: session.token, body: { text }
            });
            setHistory(prev => [...(prev || []), message]);
            setText("");
        } catch (err) {
            setError(err.message);
        } finally {
            setSending(false);
        }
    }

    return (
        <section className="chat" aria-labelledby="chat-title">
            <h2 id="chat-title">Fan chat</h2>

            <div className="chat-messages" ref={list} role="log" tabIndex={0}
                aria-label="Messages" aria-live="off"
                onScroll={event => {
                    const el = event.currentTarget;
                    atBottom.current =
                        el.scrollHeight - el.scrollTop - el.clientHeight < 60;
                }}>
                {!history && !loadError && !messages.length && (
                    <div className="skeleton-rows" role="status" aria-label="Loading chat">
                        <i /><i /><i />
                    </div>
                )}
                {loadError && !messages.length && <p className="empty">{loadError}</p>}
                {history && !messages.length && (
                    <p className="empty">No messages yet. Say something about that last over.</p>
                )}

                {messages.map(message => (
                    <article key={message.id}
                        className={message.user.id === session?.user.id ? "mine" : ""}>
                        <strong>{message.user.name}</strong>
                        <time dateTime={message.createdAt}>{time(message.createdAt)}</time>
                        <p>{message.text}</p>
                    </article>
                ))}
            </div>

            {error && <p className="error" role="alert">{error}</p>}

            <form className="composer" onSubmit={send}>
                <label className="sr-only" htmlFor="chat-text">Message</label>
                <input id="chat-text" value={text} maxLength={300}
                    autoComplete="off" enterKeyHint="send"
                    placeholder={session ? "Say something" : "Sign in to chat"}
                    readOnly={!session}
                    onClick={() => !session && onNeedLogin("Sign in to join the chat")}
                    onChange={event => setText(event.target.value)} />
                <button type="submit" disabled={sending || (session && !text.trim())}>
                    {sending ? "Sending" : "Send"}
                </button>
            </form>
        </section>
    );
}
