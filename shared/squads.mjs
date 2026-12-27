// 2023 World Cup final teams, in batting order. Scores are simulated.
const SQUADS = {
    India: [
        "Rohit Sharma", "Shubman Gill", "Virat Kohli", "Shreyas Iyer",
        "KL Rahul", "Ravindra Jadeja", "Suryakumar Yadav", "Mohammed Shami",
        "Jasprit Bumrah", "Kuldeep Yadav", "Mohammed Siraj"
    ],
    Australia: [
        "Travis Head", "David Warner", "Mitchell Marsh", "Steven Smith",
        "Marnus Labuschagne", "Glenn Maxwell", "Josh Inglis", "Mitchell Starc",
        "Pat Cummins", "Adam Zampa", "Josh Hazlewood"
    ]
};

const BOWLERS = {
    India: [
        "Jasprit Bumrah", "Mohammed Shami", "Mohammed Siraj",
        "Ravindra Jadeja", "Kuldeep Yadav"
    ],
    Australia: [
        "Mitchell Starc", "Josh Hazlewood", "Pat Cummins",
        "Glenn Maxwell", "Adam Zampa"
    ]
};

function squad(team) {
    return SQUADS[team] ||
        Array.from({ length: 11 }, (_, i) => `${team} Player ${i + 1}`);
}

function battingTeam(match, innings = match.innings) {
    return innings % 2 === 1 ? match.team1 : match.team2;
}

function bowlingTeam(match, innings = match.innings) {
    return innings % 2 === 1 ? match.team2 : match.team1;
}

function bowlerFor(team, over) {
    return (BOWLERS[team] || squad(team).slice(6))[over % 5];
}

export { squad, battingTeam, bowlingTeam, bowlerFor };
