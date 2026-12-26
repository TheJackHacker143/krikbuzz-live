# Krikbuzz Live

[Open the public demo](https://krikbuzz-live-hrushikesh.antiquecord8.chatgpt.site) · [Deployed code](edge-demo) · [Demo architecture](edge-demo/ARCHITECTURE.md) · [MERN checks](https://github.com/TheJackHacker143/krikbuzz-live/actions/runs/51743894607)

Follow a simulated India–Australia T20, lose your connection, then catch every missed delivery. Pick the next over, compare points with other fans, ask a question about the scorecard or listen to the commentary.

**React · Express · Node.js · MongoDB · native WebSocket**  
[Architecture](ARCHITECTURE.md) · [Verification](TESTING.md) · [Hinglish walkthrough](WALKTHROUGH.md) · [Mobile view](docs/mobile.png)

![India batting in the desktop match centre, with the ball feed, Ask and prediction cards](docs/match-centre.png)

The [public retest on 26 December](edge-demo/TESTING.md) delivered all 200 messages to 50 WebSockets in sequence. The estimated maximum was 184 ms. A reconnect from delivery 135520 returned the two missed balls, then the next two live ones. These measurements describe one test run.

**Review the live build** in [edge-demo](edge-demo). Start with [the replay algorithm](edge-demo/server/db.mjs), [the WebSocket hub](edge-demo/server/feed.mjs) and [the inference guide](INFERENCE.md). To run the live build's 27 tests from the repository root, use `cd edge-demo`, `npm ci` and `npm test`.

## Which version am I looking at?

| Where | How it works |
| --- | --- |
| [Public demo](https://krikbuzz-live-hrushikesh.antiquecord8.chatgpt.site) | [React and Cloudflare Workers with D1](edge-demo/README.md). Uses a 2.65-second clock and [SmolLM2](INFERENCE.md). Each of the 247 fixture deliveries has a constrained, precomputed model call. Live questions and secondary moderation use a separate Node CPU service with local fallbacks. Guests can enable open-tab alerts. Signed-in fans can opt into 10 minutes of background Web Push on a supported device. The score and replay are available to guests. |
| Repository root | React, Express, Node.js, MongoDB and native WebSockets. This separate MERN build has a two-second simulator, optional Redis, an external model adapter and optional background push. The setup, features and tests below cover this version. |

The [deployed source tree](edge-demo) includes its own setup, test evidence and data model. Development began locally on 22 December. The public branch was uploaded on 25 December. The 26 December changes add the model service, improve replay and repair offline reloads. Public Git history starts on 25 December.

## Run locally

Install Node.js 24 and npm. From the folder containing `package.json` run

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:3000. This command builds React and starts Express with a real, single-member MongoDB replica set on loopback. The first launch downloads MongoDB 7.0.24. Allow time for that download, or set `MONGOMS_SYSTEM_BINARY` to a compatible local mongod executable. Later launches reuse the files in `data/mongo`. After changing React code, stop with Ctrl+C and rerun the command.

### Test accounts

| Mode | How to test |
| --- | --- |
| Spectator | Open the home page without signing in. Score, Ask and the connection test are public. |
| Local fan | On the automatic local database only, sign in with `fan@example.test` and `CricketDemo24!`. This is a public development fixture. |
| Hosted fan | Choose **Sign in → New here? Create account** and register a fresh address. No email delivery is needed. |
| Admin | Configure a new `ADMIN_EMAIL` and a private `ADMIN_PASSWORD` on the server before launch. Log in through the same API. Public signup always creates a fan. |

The admin is inserted only once. Changing environment variables does not reset an existing password. Never publish real credentials. The local JWT secret rotates on restart unless configured, so sign back in after a restart.

### Try it in two minutes

1. Watch the ball number at the bottom and check the batting and bowling tables under **Scorecard**.
2. Ask “Who is the top scorer?” and then “Who will win tomorrow?” Compare the recorded sequence and the refusal.
3. Sign up, pick the next over and open **Fan chat** in a second tab. After the sixth legal ball, check **Leaderboard**.
4. Choose **Connection test → Run test** in the footer. This creates 50 real browser sockets for three deliveries each and checks the replay boundary.
5. Once the service worker is ready, go offline and reload. The saved scorecard shows its last timestamp. Go online to reconnect.

## Configuration and hosting

Copy `.env.example` to `.env` for local custom settings. In production use the host's secret settings. A single Node process serves React, the REST endpoints and `/ws` from one origin. It must stay running without visits.

| Setting | Purpose |
| --- | --- |
| `MONGODB_URI` | Dedicated MongoDB database with transactions, for example an Atlas connection string with a database name. Grant the app read/write access only to that database. Allow the host to reach it. |
| `JWT_SECRET` | Shared private random secret of at least 32 characters. Generate with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` in a private terminal. |
| `NODE_ENV` | Set to `production` on the host. Express binds to all interfaces and reads the host's `PORT`. |
| `TRUST_PROXY_HOPS` | Set to the correct number only behind a trusted reverse proxy with a fixed path. Keep blank for direct access. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Optional private admin bootstrap. Use an unused address and a strong password. |
| `LLM_URL`, `LLM_MODEL`, `LLM_API_KEY` | Use a compatible Chat Completions endpoint, enabled model ID and server-only key. Required to demonstrate live LLM features. Test the selected model with `npm run check:ai`. |
| `REDIS_URL` | Optional shared Redis for a second Node hub. Use a dedicated instance. Both hubs need the same MongoDB database and JWT secret. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Generate keys privately with `npm run push:keys`. Use a valid `mailto:` contact for the subject. Configure all three for background notifications. |

**Deploy** the public repository as a long-running Node web service with WebSocket upgrades enabled. Build with `npm ci --include=dev && npm run build` and start with `npm start`. Set health path `/api/health`. Alternatively build the supplied Dockerfile and inject the same variables at runtime. Use HTTPS and WSS. Check idle behaviour, disk capacity, model quota and monthly cost before relying on the host. A sleeping process pauses the simulator.

## Feature status

| Area | Implemented behaviour | Evidence and dependencies |
| --- | --- | --- |
| M1 | bcrypt password hashing, Bearer JWT, server roles, revocation | HTTP tests cover fan and admin. |
| M2 | Persisted demo, 2 s target interval, two innings and endless loops | Every fixture score is checked. |
| M3 | Ordered replay, HTTP recovery, WebSocket fan-out | Local 50-client test. Measure the public URL separately. |
| M4 | Next-over lock, unique picks, exact 10, adjacent 3, otherwise 0 | Concurrency, illegal first delivery and live leaderboard tested. |
| M5 | Match chat, five accepted messages per rolling ten seconds, moderation and HTTP 422 | MongoDB enforces the limit. A local abuse filter runs before the external model. |
| M6 | Ball-only generated lines, constrained Ask, refusal on missing facts | Tested with controlled provider responses. Unconfigured or rejected output uses grounded local fallbacks. |
| M7 | Mobile layout, keyboard controls, saved score, loading, empty and error states | Chromium desktop and mobile-width smoke test. |
| G1, G2 | Two hubs via Redis, innings report with three highlights | Redis tested locally. The model selects between computed report variants. |
| Bonus | Offline scorecard, voice Ask and opt-in wicket notifications | Offline reload verified. Speech and background push depend on browser support, permission, HTTPS and VAPID configuration. |

## AI usage log

- **22 Dec** — ChatGPT/Codex assisted with the original scorecard, simulator, visual assets, offline commentary, UI, replay design and tests.
- **25 Dec** — ChatGPT/Codex adapted the project to MERN, split the React components, implemented MongoDB transactions, Web Push and the provider checks, ran local tests and prepared the documentation.
- **26 Dec** — ChatGPT/Codex helped isolate the offline redirect failure, implement and test the replay optimisation, integrate SmolLM2, add topic caching and time-limited background push, run public API and WebSocket checks, and update these notes.
- **At runtime** — the configured provider receives only the necessary delivery phrases, a question, a chat message or computed highlights. No user email, password or token is part of those prompts. The provider sees message text, so avoid sharing private information in chat. Model failure leaves a local scorecard, recorded commentary and a narrower moderation filter.
- **Review** — read [the walkthrough](WALKTHROUGH.md), run the tests and explain the trade-offs in your own words. Local test results do not establish deployed uptime or live provider quality.

The stadium illustration is an AI-generated asset. The bundled Inter font has its license in `public/Inter-LICENSE.txt`. The match is fictional and does not consume a real sports feed.
