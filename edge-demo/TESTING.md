# Verification record

## Public retest on 25 December 2026

The public health endpoint returned `{"status":"ok"}`. In a signed-out browser, the match advanced from ball 94,820 to 94,847. Ask returned a top scorer with its scorecard reference at ball 94,824. The footer diagnostic connected 50 WebSockets, received 150 of 150 expected deliveries, measured p95 665 ms and maximum 682 ms with ±70 ms estimated clock uncertainty, and passed replay into live play. All 18 tests in this directory passed in a local run. The public site was using local fallback mode for Ask and commentary.

## Earlier verification


Measurements on 22 December 2026. The public URL is https://krikbuzz-live-hrushikesh.antiquecord8.chatgpt.site. A successful run describes one client location and one time window. Availability through January and judge-side latency cannot be inferred from it.

## Automated checks

| Check | Observation |
| --- | --- |
| npm test | 18 checks covering the fixture, scoring boundaries, auth and roles, ordered replay across loops, concurrent picks, settlement, rate limits, 422 moderation, chat fan-out, unsupported questions, constrained model responses, logout, edge release and offline calls |
| npm run load | Local Node, 50 clients × 4 balls. 200/200 deliveries. Latest recorded run p95 23 ms and maximum 23 ms. Ordered reconnect including the next live ball passed. |
| REDIS_URL set, then node test/two-hubs.mjs | Two independent Node listeners with a shared SQLite file received chat and matching ball sequences. The Redis observer counted one publication per seq. Use an isolated Redis database. |
| Browser QA | Desktop and 390/340 px preview frames, mobile prediction access, scorecard, innings switch, Ask, Analysis, public standings, and completed innings highlights. |
| Public HTTP smoke | Health, signup, login, denied fan simulation, match list, REST replay, authenticated state, prediction, duplicate 409, abuse 422, Ask, standings and logout passed. A test fan's correct pick appeared as 10 points. |
| Final public questions | Top scorer, a named batter and a Hinglish score prompt returned stored totals. A question about the World Cup was refused. |

## Public WebSocket runs

Use the app footer's **Connection test** to repeat. The diagnostic opens 50 actual same-origin WebSockets, skips the warmup interval, checks sequence continuity and measures three common deliveries per socket. It reconnects from the first measured sequence, expects the second and third again and then a live delivery. Latency uses the server release timestamp and the midpoint of the lowest round-trip time of three clock samples. The half-round-trip estimate is indicative, not a precise guaranteed offset.

| Build | Delivery count | p95 | Max | Estimated clock uncertainty | Ordered replay |
| --- | ---: | ---: | ---: | ---: | --- |
| Initial public build, SQL in the send path | 150/150 | 1,410 ms | 2,359 ms | ±142 ms | Passed |
| Scheduled release, run 1 | 150/150 | 675 ms | 923 ms | ±137 ms | Passed |
| Scheduled release, run 2 | 150/150 | 138 ms | 140 ms | ±140 ms | Passed |
| Final public build | 150/150 | 135 ms | 135 ms | ±129 ms | Passed |

An earlier development preview failed to open all sockets. The public runs above are from the in-browser diagnostic on the deployment. This environment's CLI could not resolve the public WebSocket hostname directly. The CLI load result above is local. The public HTTP checks were run separately.

## Reproduce and extend

- Run `npm ci`, `npm run build`, `npm test`, then `npm run load`. Tests use disposable state. The optional script `node test/live.mjs` needs BASE_URL set to your own deployed origin without a trailing slash. It creates a test fan and submits a prediction. Run it away from the next-over lock boundary.
- For a manual replay check, read /api/matches and copy the latest seq. Wait for two deliveries, then connect to /ws?matchId=demo&since=<copied number> over WSS. Verify consecutive integers before and after the switch to live.
- For offline verification, load a match once online, wait for service-worker activation, refresh, disable networking and reload. Check the saved timestamp and rows, restore the network and verify a fresh sequence.
- Use a browser supporting speech recognition to try the mic. Select the bell, permit notifications and leave the match open until a wicket. These permission-dependent checks and a full offline reload were not independently verified.
- For remote AI verification, provision model settings on the actual server. Verify server-side state shows modelConfigured, confirm successful inference from the provider and inspect an approved response source. Configuration alone does not prove provider success. Provider tests here use controlled doubles. The public release used local mode.
