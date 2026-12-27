export default function InningsSummary({ summary }) {
    return (
        <article className="summary">
            <p className="summary-label">
                {summary.innings % 2 === 1 ? "Innings break" : "End of match"}
            </p>
            <h3>{summary.headline}</h3>
            <p>{summary.text}</p>
            <ol>
                {summary.highlights.map(item => (
                    <li key={item.title}>
                        <strong>{item.title}</strong>
                        {item.text}
                    </li>
                ))}
            </ol>
            {summary.writtenBy === "ai" && (
                <small>Written by AI. Figures come from the scorecard.</small>
            )}
        </article>
    );
}
