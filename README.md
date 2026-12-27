# Krikbuzz Live

A live cricket match centre: ball-by-ball score, predictions, fan chat, and an
assistant that answers questions from the scorecard. A simulator keeps a T20
between India and Australia (the 2023 World Cup final teams, with simulated scores) running
while anyone is watching, and pauses after 10 minutes with no visitors.

## Run it

Needs Node 22.13+ and Postgres. Commands are for Windows PowerShell.

```powershell
cd server
copy .env.example .env        # set DATABASE_URL and JWT_SECRET
npm install
npx prisma migrate deploy
npm run dev                 # API and WebSocket on :5000

cd ../client                # in a second terminal
npm install
npm run dev                 # http://localhost:5173
```

After `npm run build` in `client`, the server also serves the web app, so
production is one address. The service worker (offline mode, notifications)
only runs in that built version.

To make a `JWT_SECRET`:
`node -p "require('crypto').randomBytes(32).toString('hex')"`

If port 5000 is taken, change `PORT` in `.env` and the address in
`client/vite.config.js`.

Redis, Gemini and notification keys are optional. See `server/.env.example`.

**Two instances with Redis:** set `$env:JWT_SECRET` to a secret made as above, run
`docker compose up --build`, then open http://localhost:8080.

**Make an admin:** sign up in the app, then `npm run make-admin -- you@example.com` in `server`.

## What's in it

| | Requirement | Where |
|---|---|---|
| M1 | Sign up, log in, fan and admin roles | `routes/auth.js`, `middleware/auth.js` |
| M2 | Every ball stored with a sequence number, correct scorecard | `engine.js`, `simulator.js`, `shared/stats.mjs` |
| M3 | WebSocket fan-out and replay after reconnecting | `websocket.js` |
| M4 | Predictions, locking, scoring, live leaderboard | `predictions.js`, `routes/predictions.js` |
| M5 | Fan chat, 5 messages per 10 s, moderation | `routes/chat.js`, `moderation.js` |
| M6 | AI commentary and "Ask the match" | `commentary.js`, `ask.js`, `grounding.js` |
| M7 | Responsive, loading/empty/error/offline states, accessible | `client/src` |
| G1 | Several instances through Redis | `bus.js` |
| G2 | Innings summary with 3 highlights | `summary.js` |
| Bonus | Wicket notifications | `push.js`, `client/public/sw.js` |
| Bonus | Scorecard works offline | `hooks/useLiveMatch.js`, `client/public/sw.js` |
| Bonus | Ask by voice, and hear the answer | `hooks/useVoice.js` |

[docs/architecture.md](docs/architecture.md) shows how it fits together, and
[docs/WALKTHROUGH.md](docs/WALKTHROUGH.md) explains how the difficult parts work.

## API

Send `Authorization: Bearer <token>` where a login is needed. Errors look like
`{ "message": "..." }`.

| | | Login |
|---|---|---|
| `GET /api/health` | `{ "status": "ok" }` | |
| `POST /api/auth/signup` | `{ email, password, name }` → `{ token, user }` | |
| `POST /api/auth/login` | `{ email, password }` → `{ token, user }` | |
| `POST /api/auth/logout` | ends every session for this user | yes |
| `GET /api/auth/me` | `{ user }` | yes |
| `GET /api/matches` | list of matches | |
| `GET /api/matches/:id/balls?since=<seq>` | `{ balls }` after `seq` | |
| `GET /api/matches/:id/scorecard` | batting, bowling, wickets, partnerships | |
| `GET /api/matches/:id/summaries` | innings summaries | |
| `POST /api/matches/:id/predictions` | `{ innings, over, bucket }` | yes |
| `GET /api/matches/:id/predictions/me` | your recent predictions | yes |
| `GET /api/matches/:id/leaderboard` | `{ leaderboard, me }` | optional |
| `GET /api/matches/:id/chat` | last 50 messages | |
| `POST /api/matches/:id/chat` | `{ text }`; 422 blocked, 429 too fast | yes |
| `POST /api/matches/:id/ask` | `{ question }` → `{ answer }` | yes |
| `POST /api/matches/:id/simulate` | bowl a ball now | admin |
| `GET /api/push/key`, `POST` and `DELETE /api/push/subscribe` | notifications | yes, except key |

`over` counts from 0, so `over: 0` is the first over. Innings numbers keep
going up as matches repeat: odd innings are India, even are Australia.

**WebSocket:** `/ws?matchId=demo&since=<seq>`. You get every ball after `since`
in order as `{ "type": "ball", "seq", "ball" }`, then a `match` message, then
live balls. Other types: `commentary`, `chat`, `leaderboard`, `summary`. Leave
out `since` to get only new balls.
A bad request gets `{ "type": "refused", "code", "message" }`, then the server closes.

## Tests

```powershell
cd server
npm run test:unit

$env:TEST_DATABASE_URL="postgresql://user:password@localhost:5432/krikbuzz_test"
npm run test:contract

$env:BASE_URL="https://your-app.example"                   # against a live site
npm run test:contract

npm run loadtest -- https://your-app.example               # 50 fans, 60 seconds
```

The contract tests use a real server and database. Run against a live site they
create a few `test-...@example.com` accounts and chat messages. The load test fails
if any client misses a ball, gets one out of order, or waits over a second.

## Deploy on Render

1. Create a Neon database and an Upstash Redis, both in Singapore.
2. Push to GitHub, then in Render choose **New > Blueprint** and pick the repo.
3. Fill in the secrets it asks for. `CLIENT_URL` is the Render address.
4. Run the contract and load tests against the live link.

The free plan sleeps after about 15 minutes without visitors, and the match stops
with it. During judging, have an uptime monitor open `/api/health` every 5 minutes,
or set `plan: starter` in `render.yaml`.
