const { squad } = require("./squads");

const NUMBER_WORDS = [
    "zero", "one", "two", "three", "four", "five", "six", "seven", "eight",
    "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen",
    "sixteen", "seventeen", "eighteen", "nineteen", "twenty"
];
const OTHER_NUMBERS =
    /\b(thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|century|centuries|double|triple|half-century|dozen|hat-?trick|both|twice|thrice|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\b/i;

function numbersIn(text) {
    const found = (text.match(/\d+(\.\d+)?/g) || []).map(Number);
    for (const word of text.toLowerCase().match(/[a-z]+/g) || []) {
        const value = NUMBER_WORDS.indexOf(word);
        if (value >= 0) found.push(value);
    }
    return found;
}

const hasNumbers = text =>
    numbersIn(text).length > 0 || OTHER_NUMBERS.test(text);

function unknownNames(text, allowed) {
    const known = new Set(allowed.join(" ").toLowerCase().match(/[a-z]+/g));
    const names = text.match(/(?<=[a-z,;:'’)\d]\s+)[A-Z][a-z]+/g) || [];
    const players = [...squad("India"), ...squad("Australia")]
        .flatMap(name => name.split(" "))
        .filter(part => new RegExp(`\\b${part}\\b`).test(text));

    return [...names, ...players].filter(n => !known.has(n.toLowerCase()));
}

const INVENTED = /\b(cover|covers|mid-?wicket|mid-?on|mid-?off|long-?on|long-?off|slip|gully|point|square|fine leg|third man|drive[sn]?|drove|pull(s|ed)?|hook(s|ed)?|cut(s)?|sweep|swept|flick(s|ed)?|glance[sd]?|loft(s|ed)?|yorker|bouncer|googly|full toss|short ball|slower|swing(s|ing)?|seam|spin|edge[sd]?|crowd|stadium|stands|umpire|review|kmph|km\/h|pace|diving|stumps? (fly|flying))\b/i;

const EVENTS = {
    FOUR: /\b(four|boundary)\b/i,
    SIX: /\b(six|maximum)\b/i,
    WICKET: /\b(wicket|bowled|caught|lbw|dismiss(ed|al)|departs|gone)\b/i,
    WIDE: /\bwide\b/i,
    NO_BALL: /\bno[- ]ball\b/i,
    DOT: /\b(dot|no run|scoreless)\b/i
};

function commentaryIsGrounded(line, ball) {
    if (typeof line !== "string") return false;
    if (line.length < 8 || line.length > 160 || /[\n<>]/.test(line)) return false;
    if (INVENTED.test(line) || OTHER_NUMBERS.test(line)) return false;

    for (const [outcome, pattern] of Object.entries(EVENTS)) {
        if (outcome !== ball.outcome && pattern.test(line)) return false;
    }

    const own = EVENTS[ball.outcome];
    if (own && ball.outcome !== "DOT" && !own.test(line)) return false;

    if (ball.isWicket) {
        for (const how of ["bowled", "caught", "lbw"]) {
            if (how !== ball.dismissal &&
                new RegExp(`\\b${how}\\b`, "i").test(line)) return false;
        }
    }

    const people = [ball.batter, ball.nonStriker, ball.bowler, ball.fielder]
        .filter(Boolean);
    if (unknownNames(line, people).length) return false;

    return numbersIn(line).every(n => n === ball.runs);
}

module.exports = {
    numbersIn, hasNumbers, unknownNames, commentaryIsGrounded
};
