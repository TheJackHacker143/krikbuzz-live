# Krikbuzz Live

[Open the match](https://krikbuzz-live-hrushikesh.antiquecord8.chatgpt.site) · [Health check](https://krikbuzz-live-hrushikesh.antiquecord8.chatgpt.site/api/health) · [Architecture](ARCHITECTURE.md)

A phone-first, simulated India vs Australia T20. A ball arrives every 2.65 seconds. Disconnect for an over, return with the last sequence number and the server sends every missing delivery before handing off to live play. All names and outcomes belong to the simulation. This is not a real match or a betting service.

## Review in 90 seconds

1. Open the live link as a guest. Compare the ball chips with **Scorecard** and select a bar in **Analysis**. The chart shows exactly which balls made up that over.
2. Ask “Who is the top scorer?” and note the answer's sequence. Ask “Who will win tomorrow?” to see an unsupported question refused. “Score kya hai?” and “Kitne wicket gire?” also work.
3. Create a fan account and pick a bucket. On narrow phones, tap **Predict over**. A wide as the first ball still locks the over. See **Leaderboard** once it finishes.
4. Open **Fan chat** in another window and send a message. Switching the network off and on exercises replay. A saved scorecard is available after a successful online load and service worker installation.
5. Use **Connection test** in the footer. It opens 50 sockets to this origin, measures three live balls per socket, then reconnects two balls behind. Keep the tab in the foreground. See [TESTING.md](TESTING.md) for measurements and caveats.

## Run the standalone project

Use Node.js 24 and npm. No external database or API key is required to start.

```sh
npm ci
npm run build
npm test
npm start
```

Open http://localhost:3000. The Node process serves the client, REST API and WebSockets on one port. The local database is created in data/. To use non-default settings, copy .env.example to .env, edit it locally, then start with `node --env-file=.env server/node.mjs`. After a UI change, run `npm run build` and reload. To run the 50-client test in an isolated instance, run `npm run load`.

### Test logins

| Access | How to test |
| --- | --- |
| Guest | Open the URL without signing in. Read scores, questions, chat and standings. |
| Fan | Choose Sign in → Create account. Use a unique test email such as fan-<random>@example.test and a fresh password of at least 8 characters. Display names, messages and points are public. Do not use a real password or post personal information. |
| Admin | Local only by default. Before signup set ADMIN_EMAIL to a new address and ADMIN_PASSWORD to a private random value of 12 or more characters. Use the ordinary login route. Public signup cannot grant admin. The contract suite generates a temporary admin to verify both allowed and denied calls. |

There are no shared privileged credentials. The isolated tests use random credentials and in-memory storage. A public deployment can reserve a dedicated admin via runtime secrets.

## Configuration

| Setting | Meaning |
| --- | --- |
| PORT, HOST | HTTP and WebSocket listener, default 3000 on all interfaces |
| DB_PATH | SQLite database file. Mount a persistent volume for the Node deployment. |
| ADMIN_EMAIL, ADMIN_PASSWORD | Optional reserved admin identity, set privately before opening signup |
| LLM_API_KEY, LLM_URL, LLM_MODEL | Optional server-only provider credentials, full chat-completions URL and model identifier. Use the example as a starting point and confirm that the model is active on your account. |
| REDIS_URL | Optional pub/sub between Node processes sharing the same local SQLite database |

The public Worker uses a D1 binding called DB. Changes to a local .env do not affect the public service. Keep credentials in host secrets. Never put them in the browser, README or commit history.

## Feature status

| Area | Delivered | Limits |
| --- | --- | --- |
| M1 | Signup, login, logout, role checks, expiring opaque bearer tokens | No email verification or account recovery |
| M2–M3 | Immutable fixture, sequenced log, legal ball totals, streaming REST replay and ordered WebSockets | A single repeating 247-delivery match. Latency depends on hosting and network. |
| M4 | Next-over picks, lock on first delivery, immutable per-user picks, 10/3/0 points and live rankings | One cumulative leaderboard across loops |
| M5 | Real-time chat, five accepted messages per 10s, 422 for abuse. Local pattern and statistical filters, with a second model check for ambiguous insults. | Multilingual moderation can miss abuse or reject valid messages. |
| M6 | SmolLM2 constrained commentary for every fixture slot, verified question topics, exact scorecard answers and refusals. | A cold or busy CPU service falls back to local intent detection. The answer source records which path was used. |
| M7 | Loading, empty and retry states, keyboard focus, named controls, semantic score tables, mobile navigation | Browser permissions and voice support vary. |
| G1 | Two Node hubs and Redis publication covered by a local integration test | Hosted Worker uses D1 and per-connection scheduled release. |
| G2 | Completed innings report with exactly three highlights under Analysis | The local report uses recorded totals. Optional model selects the report wording. |
| Bonus | Offline PWA scorecard, voice input, read-aloud commentary and opt-in wicket notifications | Guests can use open-tab alerts. Sign in, open the bell and choose **Notify for 10 minutes** to opt into Web Push. Device settings and browser support affect delivery. |

## API

Use JSON requests. Send `Authorization: Bearer <token>` for authenticated requests. All numeric over references in the prediction API are **one-based**. Cricket notation 7.2 means two legal balls into over 8.

| Method and path | Input and result |
| --- | --- |
| GET /api/health | Exactly `{"status":"ok"}` |
| POST /api/auth/signup | email, password, name → token and user. The server sets role. |
| POST /api/auth/login | email, password → token and user |
| POST /api/auth/logout | Revoke this bearer token |
| GET /api/matches | matches array with id, innings, over, seq, score, next |
| GET /api/matches/demo/balls?since=65 | balls with seq > 65, ascending. Use the latest cursor on a long-running demo. |
| WS /ws?matchId=demo&since=65 | JSON ball messages with type, seq, game, innings, over, runs, wicket, extra, isLegal, score and commentary. Also chat and leaderboard events. |
| POST /api/matches/demo/predictions | innings, over, bucket. Use the next object and one of 0-5, 6-10, 11+. Duplicate or late picks return 409. |
| GET /api/matches/demo/leaderboard | leaderboard array by points, exact calls and stable user ID |
| POST /api/matches/demo/chat | text, up to 240 characters. Abuse returns 422, rate limit returns 429. |
| POST /api/matches/demo/ask | question → answer, source and seq |
| POST /api/matches/demo/simulate | Admin advances the clock by one delivery. Missing token returns 401. Fan returns 403. |

Additional GET routes under /api/matches/demo are state, time, chat, predictions (own history) and summary. For example, use the state response to open the UI and connect with the final ball's seq. Requests for other match IDs are rejected.

## Deployment options

- **Node and Docker** — Build with `docker build -t krikbuzz .` and run `docker run --rm -p 3000:3000 -v krikbuzz-data:/data krikbuzz`. Use an always-on host with HTTPS, WebSocket upgrades and persistent storage. A Docker Compose definition for two local hubs is in deploy/compose.yaml.
- **Worker and D1** — The public deployment uses the edge function in server/edge.mjs and a React page wrapper. To self-host the Vite client, create a D1 database, copy wrangler.example.toml to wrangler.toml, set the binding ID, apply server/schema.sql followed by server/alerts.sql exactly once on a new database, build the UI and deploy with Wrangler. The example exports a static asset fallback. Keep your real config out of Git.
- The hosted preview and standalone server have separate data. For a long-running event, monitor /api/health and actual WS messages, check persistence after restarts and retain service through the judging period. A health response alone cannot prove delivery.

## Background alerts and cold starts

Open the footer’s **Saved scorecard** after watching a ball. A controlling service worker reads the same cached page used for an offline reload. On a first visit, allow the worker to install before disconnecting.

Use a separate VAPID key pair for this deployment. Set VAPID_PRIVATE_JWK to the private P-256 JWK as a single JSON string and VAPID_PUBLIC_KEY to the uncompressed base64url public key. Set WICKET_WAKE_URL to the Node service’s HTTPS /wickets/wake endpoint. Set WICKET_DISPATCH_URL on the Node service to the match server’s HTTPS /api/matches/demo/dispatch-wickets endpoint. Keep the same random WICKET_WAKE_KEY on both servers, at least 32 characters long. Store all secrets in the host environment. See [architecture](ARCHITECTURE.md) for the ten-minute opt-in and the retry policy.

A common prompt can reuse a validated model topic. The API derives the new answer from the latest stored deliveries, even if the CPU service sleeps. An unfamiliar question may use a local classifier or get a refusal. Read the source next to each answer.

## AI usage log

| Work | Assistance and checks |
| --- | --- |
| Implementation | OpenAI Codex generated the initial product code, API design, test suite, docs and revisions. The competition permits AI tools. The entrant remains responsible for reviewing and understanding the submitted code. |
| Visuals | OpenAI image generation produced the fictional stadium backdrop. The cricket diagram, flags and live data are rendered by code. Inter's licence is in public/Inter-LICENSE.txt. |
| Commentary | The simulator replays a fixed match. SmolLM2-135M-Instruct generates each of its 247 commentary lines ahead of time. The API maps each released sequence to the validated cached line. See [the inference guide](../INFERENCE.md). |
| Runtime inference | The CPU service classifies supported cricket questions and risky chat, and selects among verified report headlines. Model output cannot supply statistics. Only the text needed for classification or selection is sent. |
| Testing | Node contracts, Redis integration and live browser measurements. See TESTING.md for exact results and remaining checks. |

See [ARCHITECTURE.md](ARCHITECTURE.md) for data flow, failure modes and scaling.
