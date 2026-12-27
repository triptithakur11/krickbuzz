import { useEffect, useMemo, useReducer, useRef } from "react";
import { api, WS_URL } from "../services/api";
import { buildInnings, chase } from "../../../shared/stats.mjs";

const SAVED = "krikbuzz-scorecard";
const LONG_AWAY = 10 * 60 * 1000;

const firstInnings = innings => innings % 2 === 1 ? innings : innings - 1;

function readSaved() {
    try {
        const saved = JSON.parse(localStorage.getItem(SAVED));
        return saved?.match && Array.isArray(saved.balls) ? saved : null;
    } catch {
        return null;
    }
}

function start() {
    const saved = readSaved();
    return {
        match: saved?.match ?? null,
        balls: saved?.balls ?? [],
        updatedAt: saved?.savedAt ?? null,
        fresh: false,
        connected: false,
        error: "",
        messages: [],
        summaries: [],
        leaderboard: null
    };
}

function addBall(state, { ball, match }) {
    if (!state.match || ball.seq <= state.match.seq) return state;

    const newMatch = firstInnings(ball.innings) !== firstInnings(state.match.innings);
    const reset = ball.innings !== state.match.innings;
    const prev = state.match;

    return {
        ...state,
        updatedAt: Date.now(),
        balls: [...(newMatch ? [] : state.balls), ball],
        // Replayed balls arrive without match state, so update the score here
        match: match || {
            ...prev,
            innings: ball.innings,
            runs: (reset ? 0 : prev.runs) + ball.runs,
            wickets: (reset ? 0 : prev.wickets) + (ball.isWicket ? 1 : 0),
            legalBalls: (reset ? 0 : prev.legalBalls) + (ball.isLegal ? 1 : 0),
            target: newMatch ? null : reset ? prev.runs + 1 : prev.target,
            result: reset ? null : prev.result,
            seq: ball.seq
        }
    };
}

function reducer(state, action) {
    switch (action.type) {
        case "loaded":
            return {
                ...state, ...action.data,
                fresh: true, error: "", updatedAt: Date.now()
            };
        case "connected":
            return { ...state, connected: true, error: "" };
        case "disconnected":
            return { ...state, connected: false };
        case "error":
            return { ...state, error: action.message };
        case "ball":
            return addBall(state, action);
        case "match":
            return action.match && action.match.seq >= (state.match?.seq ?? 0)
                ? { ...state, match: action.match } : state;
        case "commentary":
            return {
                ...state,
                balls: state.balls.map(ball => ball.seq === action.seq
                    ? { ...ball, commentary: action.commentary,
                        commentaryBy: action.commentaryBy }
                    : ball)
            };
        case "chat":
            return {
                ...state,
                messages: [...state.messages, action.message].slice(-50)
            };
        case "summary":
            return {
                ...state,
                summaries: [
                    action.summary,
                    ...state.summaries.filter(
                        s => s.innings !== action.summary.innings)
                ]
            };
        case "leaderboard":
            return { ...state, leaderboard: action.leaderboard };
        default:
            return state;
    }
}

export default function useLiveMatch() {
    const [state, dispatch] = useReducer(reducer, null, start);
    const latest = useRef(state);

    useEffect(() => {
        latest.current = state;
    });

    useEffect(() => {
        let stopped = false;
        let socket;
        let timer;
        let attempts = 0;
        let lostAt = 0;
        let lastSeq = 0;

        async function load() {
            const card = await api("/matches/demo/scorecard");
            const [{ balls }, { summaries }] = await Promise.all([
                api(`/matches/demo/balls?since=${card.fromSeq}`),
                api("/matches/demo/summaries")
            ]);
            if (stopped) return;

            lastSeq = card.match.seq;
            dispatch({
                type: "loaded",
                data: {
                    match: card.match,
                    balls: balls.filter(b => b.seq <= card.match.seq),
                    summaries
                }
            });
        }

        function retry() {
            if (stopped) return;
            const base = Math.min(15000, 500 * 2 ** attempts);
            attempts += 1;
            clearTimeout(timer);
            timer = setTimeout(connect, base / 2 + Math.random() * base / 2);
        }

        async function connect() {
            clearTimeout(timer);

            try {
                if (!lastSeq || (lostAt && Date.now() - lostAt > LONG_AWAY)) {
                    await load();
                }
            } catch (error) {
                if (stopped) return;
                dispatch({ type: "error", message: error.message });
                return retry();
            }
            if (stopped) return;

            socket = new WebSocket(
                `${WS_URL}/ws?matchId=demo&since=${lastSeq}`
            );

            socket.onopen = () => {
                attempts = 0;
                lostAt = 0;
                dispatch({ type: "connected" });
            };

            socket.onmessage = event => {
                let data;
                try {
                    data = JSON.parse(event.data);
                } catch {
                    return;
                }

                if (data.type === "ball") {
                    if (data.seq <= lastSeq) return;
                    lastSeq = data.seq;
                }
                dispatch(data);
            };

            socket.onclose = () => {
                if (stopped) return;
                lostAt ||= Date.now();
                dispatch({ type: "disconnected" });
                retry();
            };
        }

        function wake() {
            const open = socket && socket.readyState <= WebSocket.OPEN;
            if (!open && document.visibilityState === "visible") {
                attempts = 0;
                connect();
            }
        }

        function offline() {
            socket?.close();
        }

        function save() {
            const { match, balls, updatedAt, fresh } = latest.current;
            if (!fresh) return;
            try {
                localStorage.setItem(SAVED, JSON.stringify({
                    match, balls, savedAt: updatedAt
                }));
            } catch {
                // storage unavailable
            }
        }

        connect();
        const saver = setInterval(save, 10000);
        window.addEventListener("online", wake);
        window.addEventListener("offline", offline);
        window.addEventListener("pagehide", save);
        document.addEventListener("visibilitychange", wake);
        document.addEventListener("visibilitychange", save);

        return () => {
            stopped = true;
            clearTimeout(timer);
            clearInterval(saver);
            window.removeEventListener("online", wake);
            window.removeEventListener("offline", offline);
            window.removeEventListener("pagehide", save);
            document.removeEventListener("visibilitychange", wake);
            document.removeEventListener("visibilitychange", save);
            socket?.close();
        };
    }, []);

    const { match, balls } = state;

    const card = useMemo(() => {
        if (!match) return null;
        const first = firstInnings(match.innings);
        return {
            match,
            chase: chase(match),
            innings: (first === match.innings ? [first] : [first, match.innings])
                .map(n => buildInnings(
                    match, n, balls.filter(b => b.innings === n)))
        };
    }, [match, balls]);

    return { ...state, card };
}
