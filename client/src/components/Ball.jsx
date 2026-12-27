const LABELS = {
    DOT: "dot ball", SINGLE: "1 run", DOUBLE: "2 runs", FOUR: "four",
    SIX: "six", WICKET: "wicket", WIDE: "wide", NO_BALL: "no-ball"
};
const MARKS = { DOT: "0", WICKET: "W", WIDE: "wd", NO_BALL: "nb" };

export default function Ball({ ball }) {
    return (
        <span className={`ball ${ball.outcome.toLowerCase()}`}>
            <span aria-hidden="true">{MARKS[ball.outcome] ?? ball.runs}</span>
            <span className="sr-only">{LABELS[ball.outcome]}</span>
        </span>
    );
}
