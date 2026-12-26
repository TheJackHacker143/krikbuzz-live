# Verification record

## Additional checks on 26 December 2026

The updated local suite passed 27/27. Five new tests cover protected subscription and dispatch endpoints, encrypted payloads and concurrent duplicate suppression, expired devices and HTTP 410, changing scores while the model sleeps, and service-worker notification tags. The push tests use throwaway device keys and an intercepted transport. They do not measure delivery on a particular phone.

Local fan-out delivered 200 messages to 50 sockets. The observed p95 was 206 ms and maximum was 228 ms. Reconnect handed off to live updates in order.

For a device check on HTTPS, sign in, open the bell, select **Notify for 10 minutes** and grant permission. Close the match tab while keeping push enabled in the browser. Check the OS notification at the next wicket. Reopen the match and stop background alerts. For offline testing, load a match online first, then disconnect, reload and compare the saved ball number with the last received snapshot.

## Public retest on 26 December 2026

The public deployment runs the Worker code in this directory. The root MERN test suite runs separately. Neither suite is the organiser’s hidden evaluation.

| Test | Result |
| --- | --- |
| HTTP contract | Health, live match, 620-ball replay, registration, login, prediction, duplicate rejection (409), standings, abuse rejection (422), logout and revoked session (401) passed. |
| Role boundary | The same simulation endpoint rejected a fan (403) and let the reserved admin advance the simulator (200). The admin session was revoked. |
| WebSocket fan-out | After all 50 clients connected, every client received the same four deliveries, 135517–135520. 200/200 in order, median 93 ms, p95 173 ms, max 184 ms. Clock estimate ±56 ms using the lowest round-trip midpoint. The simulator interval was 2650 ms. |
| Disconnect and return | Last seen 135520. At reconnect the high-water mark was 135522. Received 135521, 135522, 135523, 135524 without duplicates. |
| Long history | A complete GET from since=0 streamed 135507 balls without a gap in 3.89 s. A previous run took 53.24 s for 134788. The output still grows linearly. A real client should resume from its cursor. |
| Model integration | The public API reported llm-cache on the 620-ball replay. Top scorer, score, Hinglish score and sixes returned llm + scorecard. Weather was refused. Local inference fallbacks remain available during provider cold starts. |
| Offline | The deployed worker matched the tested file byte for byte. The worker harness fetched the real redirected HTML and returned a non-redirected scorecard on two simulated offline reloads. This does not establish offline behaviour in every browser. |
| Local test suite in this directory | 22/22 passed including all 247 cached lines, offline redirects, long-replay equivalence, predictions, role checks and moderation. Local fan-out delivered 200/200 and passed replay. |

The public WebSocket measurements used a separate external client. The built-in browser diagnostic measures three common deliveries per socket. Networks and cold starts vary. Microphone access, closed-tab notifications and long-term hosting availability are outside these checks.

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
- For remote AI verification, provision model settings on the actual server. Verify server-side state shows modelConfigured, confirm successful inference from the provider and inspect an approved response source. Configuration alone does not prove provider success. Provider tests here use controlled doubles. The 25 December release used local mode. See the 26 December retest for deployed model checks.
