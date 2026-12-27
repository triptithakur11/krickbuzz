// Needs TEST_DATABASE_URL on localhost, or BASE_URL for a deployed server
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { spawn, execFileSync } = require("child_process");
const { randomBytes, randomUUID } = require("crypto");
const WebSocket = require("ws");
const jwt = require("jsonwebtoken");

const REMOTE = process.env.BASE_URL?.replace(/\/+$/, "");
const PORT = 5199;
const BASE = REMOTE || `http://localhost:${PORT}`;
const SECRET = randomBytes(32).toString("hex");
const localOnly = { skip: REMOTE ? "needs the local server" : false };

let server;

const env = {
    ...process.env,
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    REDIS_URL: process.env.TEST_REDIS_URL || "",
    JWT_SECRET: SECRET,
    GEMINI_API_KEY: "",
    PORT: String(PORT),
    BALL_INTERVAL_MS: "250",
    CLIENT_IP_HEADER: "", TRUST_PROXY_HOPS: "0"
};

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function call(method, url, { token, body } = {}) {
    const res = await fetch(`${BASE}/api${url}`, {
        method,
        headers: {
            ...(body !== undefined && { "Content-Type": "application/json" }),
            ...(token && { Authorization: `Bearer ${token}` })
        },
        body: typeof body === "string" ? body : JSON.stringify(body)
    });
    const text = await res.text();
    return {
        status: res.status, headers: res.headers,
        body: text ? JSON.parse(text) : null
    };
}

const newUser = () => ({
    email: `test-${randomUUID()}@example.com`,
    password: "correct horse", name: "Test Fan"
});

async function signup(details = newUser()) {
    const res = await call("POST", "/auth/signup", { body: details });
    assert.equal(res.status, 201);
    return { ...details, token: res.body.token, user: res.body.user };
}

const getMatch = async () =>
    (await call("GET", "/matches")).body.find(m => m.id === "demo");

function listen(query) {
    const socket = new WebSocket(`${BASE.replace(/^http/, "ws")}/ws?${query}`);
    const messages = [];
    socket.on("message", raw => messages.push(JSON.parse(raw)));
    socket.on("error", () => {});
    const closed = new Promise(r => socket.on("close", code => r(code)));
    return {
        socket, messages, closed,
        balls: () => messages.filter(m => m.type === "ball"),
        async until(check, ms = 15000) {
            const end = Date.now() + ms;
            while (Date.now() < end) {
                const found = messages.find(check);
                if (found) return found;
                await sleep(20);
            }
            throw new Error("timed out waiting for a message");
        }
    };
}

const inOrder = (balls, from) =>
    balls.forEach((m, i) => assert.equal(m.seq, from + 1 + i));

test.before(async () => {
    if (REMOTE) return;

    const url = process.env.TEST_DATABASE_URL;
    if (!url || !["localhost", "127.0.0.1"].includes(new URL(url).hostname)) {
        throw new Error("Set TEST_DATABASE_URL to a database on localhost");
    }

    const cwd = path.join(__dirname, "..");
    execFileSync(process.execPath, [
        require.resolve("prisma/build/index.js"), "migrate", "deploy"
    ], { cwd, env });
    server = spawn("node", ["index.js"], { cwd, env, stdio: "ignore" });

    for (let i = 0; i < 100; i++) {
        if (await fetch(`${BASE}/api/health`).catch(() => null)) return;
        await sleep(100);
    }
    throw new Error("server didn't start");
});

test.after(() => server?.kill("SIGTERM"));

test("health", async () => {
    const res = await call("GET", "/health");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { status: "ok" });
});

test("signup, login and /me", async () => {
    const fan = await signup();
    assert.equal(fan.user.role, "FAN");
    assert.equal(fan.user.passwordHash, undefined);

    const login = await call("POST", "/auth/login", {
        body: { email: fan.email.toUpperCase(), password: fan.password }
    });
    assert.equal(login.status, 200);
    assert.ok(login.body.token);

    const me = await call("GET", "/auth/me", { token: login.body.token });
    assert.equal(me.body.user.email, fan.email);

    const again = await call("POST", "/auth/signup", { body: fan });
    assert.equal(again.status, 409);
});

test("bad signups are refused", async () => {
    for (const change of [
        { email: "nope" }, { password: "short" }, { name: "  " },
        { password: "x".repeat(73) }, { email: { $ne: "" } }
    ]) {
        const res = await call("POST", "/auth/signup", {
            body: { ...newUser(), ...change }
        });
        assert.equal(res.status, 400, JSON.stringify(change));
    }
    const broken = await call("POST", "/auth/signup", { body: "{oops" });
    assert.equal(broken.status, 400);
});

test("signing up as an admin doesn't work", async () => {
    const fan = await signup({ ...newUser(), role: "ADMIN" });
    assert.equal(fan.user.role, "FAN");
    const res = await call("POST", "/matches/demo/simulate", {
        token: fan.token, body: {}
    });
    assert.equal(res.status, 403);
});

test("protected routes need a token", async () => {
    for (const url of ["predictions", "chat", "ask", "simulate"]) {
        const res = await call("POST", `/matches/demo/${url}`, { body: {} });
        assert.equal(res.status, 401, url);
    }
});

test("forged tokens are refused", localOnly, async () => {
    const { user } = await signup();
    const claims = {
        userId: user.id, version: 0, role: "ADMIN",
        iss: "krikbuzz-live", aud: "krikbuzz-web"
    };
    for (const token of [
        jwt.sign(claims, "wrong-secret"),
        jwt.sign(claims, "", { algorithm: "none" }),
        jwt.sign(claims, SECRET, { algorithm: "HS512" }),
        jwt.sign({ ...claims, exp: 1 }, SECRET),
        jwt.sign({ ...claims, aud: "elsewhere" }, SECRET)
    ]) {
        const res = await call("GET", "/auth/me", { token });
        assert.equal(res.status, 401);
    }
});

test("logging out kills the token", async () => {
    const { token } = await signup();
    assert.equal((await call("POST", "/auth/logout", { token })).status, 204);
    assert.equal((await call("GET", "/auth/me", { token })).status, 401);
});

test("password guessing is throttled, even in parallel", async () => {
    const fan = await signup();
    const tries = await Promise.all(Array.from({ length: 14 }, () =>
        call("POST", "/auth/login", {
            body: { email: fan.email, password: "wrong guess" }
        })
    ));
    assert.equal(tries.filter(r => r.status === 401).length, 10);
    assert.equal(tries.filter(r => r.status === 429).length, 4);
});

test("admins can bowl a ball, and lose the right immediately", localOnly, async () => {
    const boss = await signup();
    const { PrismaClient } = require("@prisma/client");
    const db = new PrismaClient({ datasourceUrl: env.DATABASE_URL });
    const setRole = role => db.user.update({
        where: { id: boss.user.id }, data: { role }
    });
    const simulate = () => call("POST", "/matches/demo/simulate", {
        token: boss.token, body: {}
    });

    try {
        await setRole("ADMIN");
        const res = await simulate();
        assert.equal(res.status, 200);
        assert.ok(res.body.ball.seq > 0);
        await setRole("FAN");
        assert.equal((await simulate()).status, 403);
    } finally {
        await db.$disconnect();
    }
});

test("balls after seq, in order, none missing", async () => {
    const { seq } = await getMatch();
    const since = Math.max(0, seq - 5);
    const { body } = await call("GET", `/matches/demo/balls?since=${since}`);
    assert.ok(body.balls.length >= seq - since);
    inOrder(body.balls, since);

    const bad = await call("GET", "/matches/demo/balls?since=abc");
    assert.equal(bad.status, 400);
});

test("scorecard equals the sum of its balls", async () => {
    const { body: card } = await call("GET", "/matches/demo/scorecard");
    const { body } = await call("GET", "/matches/demo/balls?since=0");
    const balls = body.balls.filter(b =>
        b.innings === card.match.innings && b.seq <= card.match.seq);

    assert.equal(card.match.runs, balls.reduce((n, b) => n + b.runs, 0));
    assert.equal(card.match.wickets, balls.filter(b => b.isWicket).length);
    assert.equal(card.match.legalBalls, balls.filter(b => b.isLegal).length);
    assert.equal(card.innings.at(-1).runs, card.match.runs);
});

test("a reconnecting fan gets every missed ball before live ones", async () => {
    const first = listen("matchId=demo&since=0");
    await first.until(m => m.type === "match");
    const last = first.balls().at(-1).seq;
    inOrder(first.balls(), 0);
    first.socket.terminate();

    await sleep(REMOTE ? 8000 : 1500);

    const second = listen(`matchId=demo&since=${last}`);
    await second.until(m => m.type === "ball" && m.match && m.seq > last + 2);
    inOrder(second.balls(), last);
    assert.ok(!second.balls()[0].match, "first ball should be a replay");
    second.socket.close();
});

test("bad sockets are turned away", async () => {
    for (const query of ["matchId=demo&since=-1", "matchId=nope&since=0", "since=0"]) {
        const { closed, messages } = listen(query);
        const code = await closed;
        assert.deepEqual(messages.map(m => [m.type, m.code]), [["refused", 1008]]);
        assert.equal(code, 1008);
    }

    const evil = new WebSocket(
        `${BASE.replace(/^http/, "ws")}/ws?matchId=demo&since=0`,
        { origin: "https://evil.example" }
    );
    const error = await new Promise(r => evil.on("error", r));
    assert.match(error.message, /401|403/);
});

async function nextOver(margin = 1) {
    for (;;) {
        const match = await getMatch();
        const over = Math.floor(match.legalBalls / 6) + margin;
        if (!match.result && match.wickets < 8 && over <= 19) {
            return { innings: match.innings, over };
        }
        await sleep(200);
    }
}

test("one prediction per fan per over, even in parallel", async () => {
    const { token } = await signup();
    const target = await nextOver(2);
    const tries = await Promise.all(["0-5", "6-10", "11+", "0-5"].map(bucket =>
        call("POST", "/matches/demo/predictions", {
            token, body: { ...target, bucket }
        })
    ));
    assert.deepEqual(tries.map(r => r.status).sort(), [201, 409, 409, 409]);
});

test("an over that has started is locked", async () => {
    const { token } = await signup();
    let match;
    do {
        await sleep(50);
        match = await getMatch();
    } while (match.legalBalls % 6 === 0 || match.legalBalls % 6 > 3);

    for (const over of [Math.floor(match.legalBalls / 6)]) {
        const res = await call("POST", "/matches/demo/predictions", {
            token, body: { innings: match.innings, over, bucket: "0-5" }
        });
        assert.equal(res.status, 409);
    }
});

test("invalid predictions are refused", async () => {
    const { token } = await signup();
    for (const body of [
        { innings: 1, over: 1, bucket: "7-9" },
        { innings: 1, over: 20, bucket: "0-5" },
        { innings: 1, over: "1", bucket: "0-5" }, {}
    ]) {
        const res = await call("POST", "/matches/demo/predictions", { token, body });
        assert.equal(res.status, 400);
    }
});

test("predictions are scored 10 / 3 / 0 and reach the leaderboard", localOnly, async () => {
    const buckets = ["0-5", "6-10", "11+"];
    const fans = await Promise.all(buckets.map(() => signup()));
    const target = await nextOver();
    const made = await Promise.all(fans.map((fan, i) =>
        call("POST", "/matches/demo/predictions", {
            token: fan.token, body: { ...target, bucket: buckets[i] }
        })
    ));
    assert.ok(made.every(r => r.status === 201));

    const mine = async fan => (await call(
        "GET", "/matches/demo/predictions/me", { token: fan.token }
    )).body.predictions[0];

    let settled;
    for (let i = 0; i < 100; i++) {
        settled = await Promise.all(fans.map(mine));
        if (settled.every(p => p.settled)) break;
        await sleep(100);
    }
    assert.ok(settled.every(p => p.settled));
    if (settled[0].void) return;

    const { body } = await call("GET", "/matches/demo/balls?since=0");
    const runs = body.balls
        .filter(b => b.innings === target.innings && b.over === target.over)
        .reduce((n, b) => n + b.runs, 0);
    const actual = runs <= 5 ? 0 : runs <= 10 ? 1 : 2;
    const expected = buckets.map((_, i) =>
        [10, 3, 0][Math.abs(i - actual)]);
    assert.deepEqual(settled.map(p => p.points), expected);

    const board = await call("GET", "/matches/demo/leaderboard", {
        token: fans[actual].token
    });
    assert.ok(Array.isArray(board.body.leaderboard));
    assert.equal(board.body.me.points, 10);
});

test("chat arrives live", async () => {
    const { token } = await signup();
    const fan = listen("matchId=demo");
    await fan.until(m => m.type === "match");
    const text = `What an over ${randomUUID().slice(0, 6)}`;
    const res = await call("POST", "/matches/demo/chat", { token, body: { text } });
    assert.equal(res.status, 201);
    const heard = await fan.until(m => m.type === "chat" && m.message.text === text, 2000);
    assert.equal(heard.message.user.name, "Test Fan");
    assert.equal(heard.message.user.email, undefined);
    fan.socket.close();
});

test("abuse gets 422 and is not stored", async () => {
    const { token } = await signup();
    const text = "you are an idiot";
    const res = await call("POST", "/matches/demo/chat", { token, body: { text } });
    assert.equal(res.status, 422);
    const { body } = await call("GET", "/matches/demo/chat");
    assert.ok(!body.messages.some(m => m.text === text));
});

test("the sixth message in ten seconds gets 429", async () => {
    const { token } = await signup();
    const sent = await Promise.all(Array.from({ length: 6 }, (_, i) =>
        call("POST", "/matches/demo/chat", {
            token, body: { text: `Good ball number ${i}` }
        })
    ));
    assert.equal(sent.filter(r => r.status === 201).length, 5);
    const limited = sent.find(r => r.status === 429);
    assert.ok(Number(limited.headers.get("retry-after")) > 0);
});

test("ask answers from the data and refuses the rest", async () => {
    const { token } = await signup();
    const ask = async question => (await call("POST", "/matches/demo/ask", {
        token, body: { question }
    })).body.answer;

    const answer = await ask("Who is the top scorer?");
    const { body: card } = await call("GET", "/matches/demo/scorecard");
    const names = card.innings.flatMap(i => i.batting.map(b => b.name));
    assert.ok(names.some(name => answer.includes(name)), answer);
    assert.match(await ask("Who will win the 2030 World Cup?"), /can't answer/);
});

test("push refuses addresses that aren't push services", async () => {
    const { token } = await signup();
    const res = await call("POST", "/push/subscribe", {
        token,
        body: {
            endpoint: "http://169.254.169.254/latest/meta-data",
            keys: { p256dh: "A".repeat(87), auth: "A".repeat(22) }
        }
    });
    assert.equal(res.status, 400);
});

test("security headers are set and nothing leaks", async () => {
    const res = await call("GET", "/health");
    assert.match(res.headers.get("content-security-policy"), /default-src 'self'/);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("x-powered-by"), null);
    assert.equal((await call("GET", "/nope")).status, 404);
});
