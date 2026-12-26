import { useEffect, useState, useRef } from "react";
import { api, WS_URL } from "../services/api";

export default function useLiveMatch() {
    const [match, setMatch] = useState(null);
    const [balls, setBalls] = useState([]);
    const [error, setError] = useState("");
    const [connected, setConnected] = useState(false);
    const [liveMessages, setLiveMessages] = useState([]);
    const lastSeq = useRef(0);

    useEffect(() => {
        let stopped = false;

        async function load() {
            try {
                const matches = await api("/matches");
                const current = matches.find(m => m.id === "demo");

                if (!current) throw new Error("Match not found");

                const since = Math.max(0, current.seq - 20);

                const history = await api(
                    `/matches/${current.id}/balls?since=${since}`
                );

                if (stopped) return;

                setBalls(
                    history.balls
                        .filter(b => b.seq <= current.seq)
                        .reverse()
                        .slice(0, 20)
                );

                lastSeq.current = current.seq;
                setMatch(current);
            } catch (err) {
                if (!stopped) setError(err.message);
            }
        }

        load();

        return () => {
            stopped = true;
        };
    }, []);

    const matchId = match?.id;

    useEffect(() => {
        if (!matchId) return;

        let socket;
        let timer;
        let stopped = false;

        function connect() {
            socket = new WebSocket(
                `${WS_URL}/ws?matchId=${matchId}&since=${lastSeq.current}`
            );

            socket.onopen = () => {
                if (!stopped) setConnected(true);
            };

            socket.onmessage = event => {
                if (stopped) return;

                let data;

                try {
                    data = JSON.parse(event.data);
                } catch {
                    return;
                }

                if (data.type === "chat") {
                    setLiveMessages(prev =>
                        [...prev, data.message].slice(-50)
                    );
                    return;
                }

                if (data.type === "commentary") {
                    setBalls(prev => prev.map(ball =>
                        ball.seq === data.seq
                            ? { ...ball, commentary: data.commentary }
                            : ball
                    ));
                    return;
                }

                if (data.type !== "ball") return;
                if (data.seq <= lastSeq.current) return;

                lastSeq.current = data.seq;

                setBalls(prev =>
                    [data.ball, ...prev].slice(0, 20)
                );

                if (data.match) {
                    setMatch(data.match);
                } else {
                    setMatch(prev => {
                        const ball = data.ball;
                        const reset = prev.innings !== ball.innings;

                        return {
                            ...prev,
                            innings: ball.innings,
                            runs: (reset ? 0 : prev.runs) + ball.runs,
                            wickets: (reset ? 0 : prev.wickets) +
                                (ball.isWicket ? 1 : 0),
                            legalBalls: (reset ? 0 : prev.legalBalls) +
                                (ball.isLegal ? 1 : 0),
                            seq: ball.seq
                        };
                    });
                }
            };

            socket.onclose = () => {
                if (stopped) return;

                setConnected(false);
                timer = setTimeout(connect, 2000);
            };

            socket.onerror = () => socket.close();
        }

        connect();

        return () => {
            stopped = true;
            clearTimeout(timer);
            socket.close();
        };
    }, [matchId]);

    return {
        match,
        balls,
        error,
        connected,
        liveMessages
    };
}