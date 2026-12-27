import { useCallback, useEffect, useRef, useState } from "react";

import Auth from "./components/Auth";
import Scoreboard from "./components/Scoreboard";
import BallFeed from "./components/BallFeed";
import Scorecard from "./components/Scorecard";
import Leaderboard from "./components/Leaderboard";
import Prediction from "./components/Prediction";
import Chat from "./components/Chat";
import AskMatch from "./components/AskMatch";
import Tabs, { Panel } from "./components/Tabs";

import useLiveMatch from "./hooks/useLiveMatch";
import useMedia from "./hooks/useMedia";
import usePush from "./hooks/usePush";
import { api, whenSignedOut } from "./services/api";

const SESSION = "krikbuzz-session";

const LIVE = { id: "live", label: "Live" };
const CARD = { id: "card", label: "Scorecard" };
const PREDICT = { id: "predict", label: "Predict" };
const CHAT = { id: "chat", label: "Chat" };
const ASK = { id: "ask", label: "Ask" };

const clock = value => new Date(value)
    .toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

function ConnectionStatus({ connected }) {
    if (connected) return <span className="status live">Live</span>;
    return (
        <span className="status" role="status">
            {navigator.onLine ? "Reconnecting" : "Offline"}
        </span>
    );
}

function announcement(card, ball) {
    if (!ball || !card) return "";
    const live = card.innings.at(-1);
    const score = `${live.team} ${live.runs} for ${live.wickets}`;
    if (card.match.result) return card.match.result;
    if (ball.isWicket || ball.outcome === "SIX" || ball.outcome === "FOUR") {
        return `${ball.commentary} ${score}.`;
    }
    if (ball.isLegal && card.match.legalBalls % 6 === 0) {
        return `End of over ${ball.over + 1}. ${score}.`;
    }
    return "";
}

function Admin({ session }) {
    const [message, setMessage] = useState("");
    const [busy, setBusy] = useState(false);

    async function simulate() {
        setBusy(true);
        setMessage("");
        try {
            const { ball } = await api("/matches/demo/simulate", {
                method: "POST", token: session.token
            });
            setMessage(`Bowled ball ${ball.seq}.`);
        } catch (err) {
            setMessage(err.message);
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className="admin" aria-label="Admin">
            <button type="button" className="quiet" disabled={busy} onClick={simulate}>
                Bowl a ball now
            </button>
            <span role="status">{message}</span>
        </section>
    );
}

function Loading({ error }) {
    return (
        <main className="loading">
            {error ? (
                <div role="alert">
                    <h1>We can't load the match</h1>
                    <p>{error} We'll keep trying.</p>
                    <button type="button" onClick={() => window.location.reload()}>
                        Try now
                    </button>
                </div>
            ) : (
                <div className="skeleton" role="status" aria-label="Loading the match">
                    <i className="s-line" /><i className="s-score" />
                    <i className="s-line" /><i className="s-block" />
                </div>
            )}
        </main>
    );
}

export default function App() {
    const live = useLiveMatch();
    const { card, balls, connected } = live;
    const wide = useMedia("(min-width: 960px)");

    const [session, setSession] = useState(() => {
        try {
            return JSON.parse(sessionStorage.getItem(SESSION));
        } catch {
            return null;
        }
    });
    const [loginReason, setLoginReason] = useState(null);
    const [picked, setPicked] = useState("live");
    const [board, setBoard] = useState({ list: null, me: null, error: "" });
    const [predictions, setPredictions] = useState([]);
    const [scrolled, setScrolled] = useState(false);
    const scoreEnd = useRef(null);

    const push = usePush(session);
    const token = session?.token;
    const ready = Boolean(card);

    const signOut = useCallback(() => {
        setSession(null);
        setPredictions([]);
        setBoard(prev => ({ ...prev, me: null }));
        sessionStorage.removeItem(SESSION);
    }, []);

    useEffect(() => whenSignedOut(signOut), [signOut]);

    function login(data) {
        setSession(data);
        sessionStorage.setItem(SESSION, JSON.stringify(data));
        setLoginReason(null);
    }

    function logout() {
        api("/auth/logout", { method: "POST", token }).catch(() => {});
        signOut();
    }

    const loadPoints = useCallback(async () => {
        try {
            const [data, mine] = await Promise.all([
                api("/matches/demo/leaderboard", { token }),
                token ? api("/matches/demo/predictions/me", { token }) : null
            ]);
            setBoard({ list: data.leaderboard, me: data.me, error: "" });
            if (mine) setPredictions(mine.predictions);
        } catch (err) {
            setBoard(prev => ({ ...prev, error: err.message }));
        }
    }, [token]);

    useEffect(() => {
        // Spread requests out so every fan doesn't ask at once
        const delay = live.leaderboard ? Math.random() * 2000 : 0;
        const timer = setTimeout(loadPoints, delay);
        return () => clearTimeout(timer);
    }, [loadPoints, live.leaderboard, connected]);

    useEffect(() => {
        if (!ready) return;
        const observer = new IntersectionObserver(([entry]) =>
            setScrolled(!entry.isIntersecting && entry.boundingClientRect.top < 60));
        observer.observe(scoreEnd.current);
        return () => observer.disconnect();
    }, [ready]);

    if (!card) return <Loading error={live.error} />;

    const { match } = card;
    const current = card.innings.at(-1);
    const tabs = wide ? [LIVE, CARD, ASK] : [LIVE, CARD, PREDICT, CHAT, ASK];
    const tab = tabs.some(t => t.id === picked) ? picked : "live";

    const predict = (
        <>
            <Prediction
                key={`${match.innings}-${Math.floor(match.legalBalls / 6)}`}
                match={match} session={session} predictions={predictions}
                onMade={made => setPredictions(prev => [made, ...prev])}
                onNeedLogin={setLoginReason} />
            <Leaderboard
                leaderboard={board.list} me={board.me} error={board.error}
                userId={session?.user.id} onRetry={loadPoints} />
        </>
    );
    const chat = (
        <Chat session={session} liveMessages={live.messages}
            connected={connected} onNeedLogin={setLoginReason} />
    );

    return (
        <>
            <a className="skip" href="#match">Skip to the match</a>

            <header className="topbar">
                <span className="brand">Krikbuzz</span>
                <ConnectionStatus {...live} />

                <div className="topbar-actions">
                    {push.status !== "hidden" && (
                        <button type="button" className="quiet"
                            aria-pressed={push.status === "on"}
                            disabled={push.status === "busy" || push.status === "blocked"}
                            aria-label="Wicket alerts"
                            title={push.status === "blocked"
                                ? "Notifications are blocked in your browser settings"
                                : undefined}
                            onClick={() => session
                                ? push.toggle()
                                : setLoginReason("Sign in to get wicket alerts")}>
                            {push.status === "on" ? "Alerts on"
                                : push.status === "blocked" ? "Alerts blocked"
                                    : wide ? "Wicket alerts" : "Alerts"}
                        </button>
                    )}
                    {session ? (
                        <button type="button" className="quiet" onClick={logout}>Sign out</button>
                    ) : (
                        <button type="button" onClick={() => setLoginReason("")}>Sign in</button>
                    )}
                </div>
            </header>

            {push.error && <p className="banner" role="alert">{push.error}</p>}
            {!live.fresh && live.error && (
                <p className="banner" role="status">
                    You're offline. This is the scorecard as of{" "}
                    {clock(live.updatedAt)}.
                </p>
            )}

            <main id="match" className="layout">
                <div className="column">
                    <Scoreboard card={card} balls={balls} />
                    <div ref={scoreEnd} />

                    <div className="tabbar">
                        {scrolled && (
                            <p className="mini-score" aria-hidden="true">
                                <span>{current.team}</span>
                                <b>{current.runs}/{current.wickets}</b>
                                <span>({current.overs})</span>
                                {card.chase && !match.result &&
                                    <span className="mini-need">
                                        need {card.chase.runsNeeded} off {card.chase.ballsLeft}
                                    </span>}
                            </p>
                        )}
                        <Tabs tabs={tabs} active={tab} onChange={setPicked} />
                    </div>

                    <Panel id="live" active={tab}>
                        <BallFeed balls={balls} summaries={live.summaries}
                            currentInnings={match.innings} />
                    </Panel>
                    <Panel id="card" active={tab}><Scorecard card={card} /></Panel>
                    {!wide && <Panel id="predict" active={tab}>{predict}</Panel>}
                    {!wide && <Panel id="chat" active={tab}>{chat}</Panel>}
                    <Panel id="ask" active={tab}>
                        <AskMatch session={session} onNeedLogin={setLoginReason} />
                    </Panel>
                </div>

                {wide && (
                    <aside className="column side" aria-label="Predictions and chat">
                        {predict}
                        {chat}
                    </aside>
                )}
            </main>

            {session?.user.role === "ADMIN" && <Admin session={session} />}

            <footer>
                This match is simulated. The players are real, but nothing here really happened, and they have no connection with this app.
            </footer>

            <p className="sr-only" aria-live="polite">
                {announcement(card, balls.at(-1))}
            </p>

            {loginReason !== null && (
                <Auth reason={loginReason} onLogin={login}
                    onClose={() => setLoginReason(null)} />
            )}
        </>
    );
}
