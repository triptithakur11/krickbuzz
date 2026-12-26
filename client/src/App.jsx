import "./App.css";
import { useEffect, useState } from "react";

import Auth from "./components/Auth";
import Scoreboard from "./components/Scoreboard";
import BallFeed from "./components/BallFeed";
import Leaderboard from "./components/Leaderboard";
import Prediction from "./components/Prediction";
import Chat from "./components/Chat";
import AskMatch from "./components/AskMatch";

import useLiveMatch from "./hooks/useLiveMatch";
import { api } from "./services/api";

function App() {
    const {
        match,
        balls,
        error,
        connected,
        liveMessages
    } = useLiveMatch();

    const [session, setSession] = useState(() => {
        try {
            return JSON.parse(sessionStorage.getItem("krikbuzz-session"));
        } catch {
            return null;
        }
    });

    const [leaderboard, setLeaderboard] = useState([]);
    const [leaderboardError, setLeaderboardError] = useState("");
    const [leaderboardLoading, setLeaderboardLoading] = useState(true);
    const [adminMessage, setAdminMessage] = useState("");
    const [adminLoading, setAdminLoading] = useState(false);

    function login(data) {
        setSession(data);
        sessionStorage.setItem("krikbuzz-session", JSON.stringify(data));
    }

    function logout() {
        setSession(null);
        sessionStorage.removeItem("krikbuzz-session");
    }

    const matchId = match?.id;

    useEffect(() => {
        if (!matchId) return;

        let stopped = false;
        let timer;

        async function loadLeaderboard() {
            try {
                const data = await api(
                    `/matches/${matchId}/leaderboard`
                );

                if (!stopped) {
                    setLeaderboard(data.leaderboard);
                    setLeaderboardError("");
                }
            } catch (err) {
                if (!stopped) setLeaderboardError(err.message);
            } finally {
                if (!stopped) {
                    setLeaderboardLoading(false);
                    timer = setTimeout(loadLeaderboard, 5000);
                }
            }
        }

        loadLeaderboard();

        return () => {
            stopped = true;
            clearTimeout(timer);
        };
    }, [matchId]);

    async function simulate() {
        setAdminLoading(true);
        setAdminMessage("");

        try {
            await api(`/matches/${matchId}/simulate`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${session.token}`
                }
            });

            setAdminMessage("Delivery simulated.");
        } catch (err) {
            setAdminMessage(err.message);
        } finally {
            setAdminLoading(false);
        }
    }

    if (error) {
        return (
            <div className="panel">
                <p className="error">{error}</p>
                <button onClick={() => window.location.reload()}>
                    Retry
                </button>
            </div>
        );
    }

    if (!match) return <p className="loading">Loading live match...</p>;

    return (
        <>
            <header className="navbar">
                <div className="brand">
                    🏏 Krikbuzz<span>Live</span>
                </div>

                {session && (
                    <div className="user-info">
                        <span>{session.user.name}</span>
                        <button className="secondary" onClick={logout}>
                            Logout
                        </button>
                    </div>
                )}
            </header>

            <main className="dashboard">
                <div className="main-column">
                    <Scoreboard match={match} connected={connected} />

                    <Prediction
                        key={`${session?.user.id}-${match.innings}-${Math.floor(match.legalBalls / 6)}`}
                        match={match}
                        session={session}
                    />

                    <BallFeed balls={balls} />
                </div>

                <aside className="side-column">
                    {!session && <Auth onLogin={login} />}

                    {session?.user.role === "ADMIN" && (
                        <section className="panel">
                            <h2>Admin Controls</h2>
                            <button
                                disabled={adminLoading}
                                onClick={simulate}
                            >
                                Simulate Delivery
                            </button>
                            <p>{adminMessage}</p>
                        </section>
                    )}

                    <Leaderboard
                        leaderboard={leaderboard}
                        loading={leaderboardLoading}
                        error={leaderboardError}
                    />

                    <Chat
                        matchId={matchId}
                        session={session}
                        liveMessages={liveMessages}
                    />

                    <AskMatch
                        matchId={matchId}
                        session={session}
                    />
                </aside>
            </main>

            <footer>
                Krikbuzz Live · Simulated Cricket Match Centre
            </footer>
        </>
    );
}

export default App;