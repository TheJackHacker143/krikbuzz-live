# Verification and API contract

## Local evidence from 25 December 2026

| Check | Result |
| --- | --- |
| `npm run build` | Production React bundle built |
| `npm test` | 16 passed, 0 failed using Node 24 and real MongoDB 7.0.24 in temporary replica sets |
| `npm run load` | Two successive local runs with 50 WebSockets each. Both received 200/200 in order. The two p95 values were 85 and 62 ms. Maxima were 91 and 63 ms. Longest ball intervals were 2,008 and 2,002 ms. Estimated clock uncertainty was ±16 and ±7 ms. Both replay checks passed. |
| `npm run test:redis` | One integration test passed with two Node application instances, a shared database and local Redis. One timer won and chat crossed instances. |
| Browser smoke check | Chromium at 1360 × 970 and 390 × 844. Signup, Ask, prediction, chat, leaderboard, analysis, scorecard and offline reload followed by online recovery worked. |
| AI and notifications | Controlled Chat Completions responses tested slow and fabricated output, moderation and reports. Push subscription validation and persistence were tested without sending. |

An earlier 2.4-second scheduler exceeded the three-second interval in one clean-install run. The revised scheduler targets an absolute deadline every two seconds, and each live frame is serialized once per hub. The checks above used the revised code.

These results are local. They do not certify a public URL, real provider quota, two deployed hosts, remote notification delivery, microphone support or uptime.

## Reproduce

```sh
npm ci
npm run build
npm test
npm run load
```

The tests use isolated replica sets and do not use the application's MongoDB URI. The optional Redis test needs a separate, disposable Redis instance. Set `REDIS_URL` for that test and run `npm run test:redis`. Never point the Redis test at the live channel. The workflow in `.github/workflows/ci.yml` runs these checks with its own Redis.

For the provider check set the three LLM variables in `.env`, then run `npm run check:ai`. It sends four example prompts and reports one result for each capability. It consumes provider quota and exits unsuccessfully if a result is unavailable or invalid.

For a deployed server you control, set `BASE_URL` to the public HTTPS origin without a trailing slash and run `npm run load`. The load driver synchronizes clocks using the minimum round-trip sample, waits for all 50 sockets, measures four common live deliveries and reconnects after missing two or more balls. The in-browser footer test uses three balls. Repeat in an incognito window from another network.

## Contract

All requests use JSON. Supply `Authorization: Bearer <token>` on protected routes. Use `demo` for `:id`.

| Method and path | Input | Success |
| --- | --- | --- |
| GET `/api/health` | Public | `{"status":"ok"}` |
| POST `/api/auth/signup` | `{email,password,name}` | 201 with `{token,user}` |
| POST `/api/auth/login` | `{email,password}` | `{token,user}` |
| POST `/api/auth/logout` | Bearer | Invalidate all tokens for this account |
| GET `/api/matches` | Public | `{matches}` with current sequence and next eligible over |
| GET `/api/matches/:id/balls?since=65` | Nonnegative integer | `{balls}` in ascending order, strictly greater than the cursor |
| WS `/ws?matchId=demo&since=65` | Native WebSocket | JSON `type: "ball"` frames with integer `seq`, then live frames |
| POST `/api/matches/:id/predictions` | Bearer and `{innings,over,bucket}` | 201 with `{prediction}`. Over numbers start at 1. Buckets are strings `0-5`, `6-10` and `11+`. |
| GET `/api/matches/:id/predictions` | Bearer | Last 50 personal picks |
| GET `/api/matches/:id/leaderboard` | Public | `{leaderboard}` |
| POST `/api/matches/:id/chat` | Bearer and `{text}` | 201 with `{message}` |
| GET `/api/matches/:id/chat` | Public | `{messages}` |
| POST `/api/matches/:id/ask` | `{question}` | `{answer,source,seq}` with innings when applicable |
| POST `/api/matches/:id/simulate` | Admin Bearer | Advance one delivery and return `{ball}` |
| GET `/api/matches/:id/state` | Optional Bearer | Current game, chat, ranking and personal picks |
| GET `/api/matches/:id/time` | Public | `{serverTime,seq}` |
| GET `/api/matches/:id/summary` | Public | Last completed innings report for this game or null |
| GET or POST `/api/matches/:id/push` | Public key lookup or browser subscription | Public key or null, subscription stored when enabled |

Additional WebSocket events include `chat`, `leaderboard`, `summary` and `commentary`. Only `ball` advances the cursor. The client can request chat catch-up with `&chat=<lastMessageId>`.

### Negative checks

- Missing credentials must return 401. A fan calling simulate must receive 403, even if signup submitted an admin role.
- A bad cursor or bucket returns 400. Unknown matches return 404. Duplicate and locked picks return 409.
- Abuse returns 422 and never appears in chat. A sixth accepted attempt in the same ten-second window returns 429.
- Compare the Ask result at its returned sequence with the stored deliveries. A question about tomorrow should be refused.
- For background push, allow notifications on HTTPS, close the match tab and observe a wicket. Verify opt-out. Test voice input with a real microphone in a supported browser.
