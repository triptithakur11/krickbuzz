// Usage: npm run loadtest -- <url>[,<url>] [--clients 50] [--seconds 60]
const WebSocket = require("ws");

const args = process.argv.slice(2);
const option = (name, fallback) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? Number(args[i + 1]) : fallback;
};

const urls = (args[0]?.startsWith("http") ? args[0] : "http://localhost:5000")
    .split(",").map(u => u.replace(/\/+$/, ""));
const CLIENTS = option("clients", 50);
const SECONDS = option("seconds", 60);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const arrivals = new Map();
const createdAt = new Map();
const problems = [];

function start(id, since) {
    const client = { id, last: since, first: since, received: 0, reconnects: 0 };
    client.url = urls[id % urls.length];

    client.connect = () => {
        const url = client.url.replace(/^http/, "ws");
        const socket = new WebSocket(
            `${url}/ws?matchId=demo&since=${client.last}`
        );
        client.socket = socket;
        client.synced = false;

        socket.on("message", raw => {
            const now = Date.now();
            const data = JSON.parse(raw);
            if (data.type === "match") client.synced = true;
            if (data.type !== "ball") return;

            if (data.seq !== client.last + 1) {
                problems.push(`client ${id}: got ${data.seq} after ${client.last}`);
            }
            client.last = data.seq;
            client.received += 1;

            if (client.synced) {
                createdAt.set(data.seq, Date.parse(data.ball.createdAt));
                if (!arrivals.has(data.seq)) arrivals.set(data.seq, []);
                arrivals.get(data.seq).push(now);
            }
        });
        socket.on("error", () => {});
        socket.on("close", () => {
            if (client.done) return;
            client.reconnects += 1;
            client.url = urls[(urls.indexOf(client.url) + 1) % urls.length];
            setTimeout(client.connect, client.offline || 500);
        });
    };

    client.connect();
    return client;
}

const percentile = (sorted, p) =>
    sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];

async function main() {
    const matches = await (await fetch(`${urls[0]}/api/matches`)).json();
    const since = matches.find(m => m.id === "demo").seq;

    console.log(`${CLIENTS} clients on ${urls.join(" and ")} for ${SECONDS}s, from ball ${since}`);
    const clients = Array.from({ length: CLIENTS }, (_, i) => start(i, since));

    await sleep(SECONDS * 400);
    const dropped = clients.filter((_, i) => i % 3 === 0);
    console.log(`cutting off ${dropped.length} clients for 7s`);
    for (const client of dropped) {
        client.offline = 7000;
        client.socket.terminate();
    }

    await sleep(SECONDS * 600);

    const target = Math.max(...clients.map(c => c.last));
    await sleep(1500);
    for (const c of clients) {
        c.done = true;
        if (c.last < target) problems.push(`client ${c.id}: stopped at ${c.last}, expected ${target}`);
        c.socket.close();
    }

    const spread = [];
    const delay = [];
    const beats = [];
    const seqs = [...arrivals.keys()].sort((a, b) => a - b);
    seqs.forEach((seq, i) => {
        const times = arrivals.get(seq);
        const first = Math.min(...times);
        for (const t of times) {
            spread.push(t - first);
            delay.push(t - createdAt.get(seq));
        }
        if (i && seqs[i - 1] === seq - 1) {
            beats.push(first - Math.min(...arrivals.get(seq - 1)));
        }
    });

    const show = (label, list) => {
        list.sort((a, b) => a - b);
        console.log(`${label.padEnd(28)} p50 ${percentile(list, 0.5)}ms  p95 ${percentile(list, 0.95)}ms  max ${list.at(-1)}ms`);
    };

    if (!seqs.length) problems.push("no live balls arrived");
    else {
        console.log(`\nballs seen live              ${seqs.length}`);
        console.log(`messages checked             ${clients.reduce((n, c) => n + c.received, 0)}`);
        console.log(`reconnects                   ${clients.reduce((n, c) => n + c.reconnects, 0)}`);
        show("stored -> received", delay);
        show("first -> last client", spread);
        show("gap between balls", beats);
        if (delay.at(-1) > 1000) problems.push("a ball took over 1s to arrive");
        if (beats.at(-1) > 3000) problems.push("over 3s between two balls");
    }

    console.log(problems.length
        ? `\nFAIL\n${problems.slice(0, 20).join("\n")}` : "\nPASS");
    process.exit(problems.length ? 1 : 0);
}

main().catch(error => { console.error(error.message); process.exit(1); });
