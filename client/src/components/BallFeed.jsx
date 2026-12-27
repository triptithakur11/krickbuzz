import { useEffect, useMemo, useRef, useState } from "react";
import Ball from "./Ball";
import InningsSummary from "./InningsSummary";

const KEY = new Set(["WICKET", "FOUR", "SIX"]);
const FIRST_OVERS = 6;

function groupByOver(balls) {
    const groups = [];
    for (let i = balls.length - 1; i >= 0; i--) {
        const ball = balls[i];
        const last = groups.at(-1);
        if (last?.innings === ball.innings && last.over === ball.over) {
            last.balls.push(ball);
        } else {
            groups.push({
                innings: ball.innings, over: ball.over, bowler: ball.bowler,
                balls: [ball]
            });
        }
    }
    return groups;
}

function Delivery({ ball }) {
    const big = ball.outcome === "WICKET" || ball.outcome === "SIX";

    return (
        <li className={`delivery ${ball.outcome.toLowerCase()} ${big ? "big" : ""}`}>
            <span className="delivery-over">{ball.over}.{ball.ball}</span>
            <Ball ball={ball} />
            <p>{ball.commentary || `${ball.runs} runs`}</p>
        </li>
    );
}

export default function BallFeed({ balls, summaries, currentInnings }) {
    const [keyOnly, setKeyOnly] = useState(false);
    const [showAll, setShowAll] = useState(false);
    const [seenSeq, setSeenSeq] = useState(null);
    const top = useRef(null);
    const newest = useRef(0);

    const latestSeq = balls.at(-1)?.seq ?? 0;

    useEffect(() => {
        newest.current = latestSeq;
    }, [latestSeq]);

    useEffect(() => {
        const observer = new IntersectionObserver(([entry]) => {
            const scrolledPast = !entry.isIntersecting &&
                entry.boundingClientRect.top < 0;
            setSeenSeq(scrolledPast ? newest.current : null);
        });
        observer.observe(top.current);
        return () => observer.disconnect();
    }, []);

    const groups = useMemo(() => groupByOver(
        keyOnly ? balls.filter(b => KEY.has(b.outcome)) : balls
    ), [balls, keyOnly]);

    const visible = showAll ? groups : groups.slice(0, FIRST_OVERS);
    const unseen = seenSeq === null ? 0 : latestSeq - seenSeq;

    const summaryFor = innings => summaries.find(s => s.innings === innings);
    const previous = currentInnings % 2 === 1 && summaryFor(currentInnings - 1);

    return (
        <section className="feed" aria-labelledby="feed-title">
            <div className="feed-head" ref={top}>
                <h2 id="feed-title">Ball by ball</h2>
                <div className="segmented" role="group" aria-label="Show">
                    <button type="button" aria-pressed={!keyOnly}
                        onClick={() => setKeyOnly(false)}>All</button>
                    <button type="button" aria-pressed={keyOnly}
                        onClick={() => setKeyOnly(true)}>Key moments</button>
                </div>
            </div>

            {unseen > 0 && (
                <button type="button" className="new-balls"
                    onClick={() => top.current.scrollIntoView({ block: "center" })}>
                    {unseen} new ball{unseen === 1 ? "" : "s"}
                </button>
            )}

            {!groups.length && (
                <p className="empty">
                    {keyOnly
                        ? "No boundaries or wickets yet."
                        : "The first ball is on its way."}
                </p>
            )}

            {visible.map((group, i) => {
                const startsInnings =
                    visible[i - 1]?.innings !== group.innings;
                const summary = startsInnings && summaryFor(group.innings);
                const runs = group.balls.reduce((n, b) => n + b.runs, 0);
                const wickets = group.balls.filter(b => b.isWicket).length;

                return (
                    <div key={`${group.innings}-${group.over}`}>
                        {summary && <InningsSummary summary={summary} />}
                        <div className="over">
                            <h3>
                                Over {group.over + 1}
                                <span>{group.bowler}</span>
                                {!keyOnly && (
                                    <b>
                                        {runs} run{runs === 1 ? "" : "s"}
                                        {wickets > 0 && `, ${wickets} wkt${wickets > 1 ? "s" : ""}`}
                                    </b>
                                )}
                            </h3>
                            <ol>
                                {group.balls.map(ball =>
                                    <Delivery key={ball.seq} ball={ball} />)}
                            </ol>
                        </div>
                    </div>
                );
            })}

            {!showAll && groups.length > FIRST_OVERS && (
                <button type="button" className="quiet wide"
                    onClick={() => setShowAll(true)}>
                    Show all {groups.length} overs
                </button>
            )}

            {previous && (showAll || groups.length <= FIRST_OVERS) &&
                <InningsSummary summary={previous} />}
        </section>
    );
}
