# Architecture

Krikbuzz Live is one Node.js server that serves the web app, the API and the
WebSocket, and also bowls the balls. PostgreSQL is the permanent record. Redis
carries messages between servers when there is more than one.

[architecture.png](architecture.png) shows all of this as a picture.
[WALKTHROUGH.md](WALKTHROUGH.md) explains the difficult parts in more depth.

## Today

```mermaid
flowchart TD
    Fans[Fans in the browser] -->|HTTPS and WebSocket| Proxy[Render proxy]
    Proxy --> Server[Node.js server<br/>API, WebSocket, simulator]
    Server --> PG[(PostgreSQL on Neon)]
    Server --> Redis[(Redis on Upstash)]
    Server --> Gemini[Gemini]
    Server --> Push[Browser push services]
```

The server, database and Redis are all in Singapore, so calls between them are short.

| Part | Job | If it's down |
|---|---|---|
| PostgreSQL | Stores matches, balls, users, predictions, chat and summaries | The app stops |
| Redis | Pub/sub between servers, and rate limit counts | One server carries on and counts limits itself |
| Gemini | Commentary, summaries, chat checks, unusual questions | Our own text, rules and word filter take over |
| Push services | Deliver wicket alerts | No alerts, everything else works |

## How a ball reaches every fan

```mermaid
sequenceDiagram
    participant F1 as Fans on server 1
    participant S1 as Server 1
    participant PG as PostgreSQL
    participant R as Redis
    participant S2 as Server 2
    participant F2 as Fans on server 2
    S1->>PG: lock the match, save ball 58
    S1->>F1: ball 58
    S1->>R: publish to krikbuzz:live
    R->>S2: ball 58
    S2->>F2: ball 58
```

- Every server tries to bowl. A lock on the match row lets only one through.
- The ball is saved before anyone sees it.
- Fans never connect to Redis, only to a server.
- Redis doesn't keep messages. A server that sees ball 58 after 56 reads 57 from
  PostgreSQL.

The match pauses after 10 minutes with no visitors, and the next visitor starts it
again. Health checks don't count as visits.

## How a fan catches up

```mermaid
sequenceDiagram
    participant P as Phone
    participant S as Any server
    participant PG as PostgreSQL
    Note over P: signal lost, last ball seen was 58
    P->>S: /ws?matchId=demo&since=58
    S->>PG: balls after 58
    PG-->>S: 59 to 63
    S->>P: 59 to 63 in order, then live balls
```

The phone keeps the last ball number in the page's memory, so it can reconnect to any
server. After a refresh, or more than 10 minutes away, the page loads the current
scorecard and carries on from there.

## How the AI is kept to the facts

| Feature | What Gemini does | What our code does |
|---|---|---|
| Ask the match | Picks fact ids | Writes the facts from saved balls and prints them |
| Commentary | Rewrites our line | Checks numbers, names and events, and keeps ours if it fails |
| Innings summary | Picks 3 moments, writes a short text | Prepares the moments, rejects any text with numbers |
| Chat | Says safe or unsafe | Runs a word filter first |

## Security

- Passwords are hashed with bcrypt.
- Login tokens last 12 hours. Logging out cancels all of that user's tokens.
- The role is read from the database on every request, not from the token.
- zod checks request bodies, and helmet sets the security headers.
- Logins, chat, questions and the API as a whole are rate limited.

## Growing to 100,000 fans

```mermaid
flowchart TD
    Fans[100,000 fans] --> LB[Load balancer]
    LB --> S1[Server 1]
    LB --> S2[Server 2]
    LB --> SN[Server 10 to 20]
    S1 & S2 & SN --> Redis[(Redis)]
    S1 & S2 & SN --> PG[(PostgreSQL)]
```

This is the plan, not what is running. The code is the same; only the number of
servers changes. We have run two servers together with Docker Compose.

10 to 20 servers is an estimate. We measured 4,000 fans on one server on a laptop, with
95% of balls arriving within 48 ms.

## Known limits

- Old balls are never deleted, so `GET /api/matches/demo/balls?since=0` gets slower as
  matches repeat.
- On Render, a refused WebSocket closes with code 1006 instead of 1008. The server sends
  the reason as a message first.
- The free Render plan sleeps when idle and runs only one server.

## Where things are

| Folder or file | What it holds |
|---|---|
| `client/src` | The React web app |
| `client/public/sw.js` | Offline page and wicket alerts |
| `server/index.js` | Starts the server, sets up the API |
| `server/simulator.js`, `engine.js` | Bowls the balls |
| `server/websocket.js`, `bus.js` | Live messages, replay, Redis pub/sub |
| `server/ai.js`, `ask.js`, `commentary.js`, `summary.js`, `grounding.js` | AI and its checks |
| `server/prisma` | Database tables and migrations |
| `shared` | Scorecard maths and squads, used by both sides |
| `render.yaml` | Render setup |
| `docker-compose.yml`, `nginx.conf` | Two servers on a laptop |
