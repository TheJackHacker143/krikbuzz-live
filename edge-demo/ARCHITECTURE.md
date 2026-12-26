# How a ball reaches a fan

The central invariant is **one global sequence and a time gate**. A fan can replay a delivery only after its scheduled release. The public match ID stays `demo` across innings and repeated games.

```mermaid
flowchart TD
  A["T20 simulator"] --> B["Recorded deliveries"]
  B --> C["Sequenced ball log"]
  D["SQL clock"] --> E["Release cursor"]
  C --> F["Match service"]
  E --> F
  F --> G["REST snapshot and replay"]
  F --> H["WebSocket feed"]
  G --> I["React match centre"]
  H --> I
  I --> J["Auth, picks, chat and Ask"]
  J --> K["Users and match records"]
  J --> L["Approved model choices"]
  L --> J
  K --> H
```

## Where the code runs

| Component | Public link | Standalone |
| --- | --- | --- |
| Web | React via a thin Vinext page shell | Same React components built by Vite |
| Requests | server/edge.mjs Worker and WebSocketPair | server/node.mjs HTTP and ws |
| Durable state | D1 | node:sqlite, WAL, persistent file |
| Fan-out | Per-socket timer over prefetched, committed rows | One pump per process and optional Redis pub/sub |
| Shared code | server/api.mjs, server/cricket.mjs, server/db.mjs, server/feed.mjs, server/ai.mjs, src/stats.js | Same |

## Sequence, score and replay

1. The simulator produces two scripts of 120 legal balls plus seven extras. W means bowled, w means wide and n means a no-ball. A wide or no-ball adds one run and does not advance the legal count. This fixture contains no byes, run-outs, super overs or free-hit dismissals. Strike changes on odd bat runs and after six legal balls.
2. In one transaction the app seeds the 247 reusable delivery records and an epoch. The first view starts in the middle of an innings. Each permanent balls row links an absolute integer seq to one immutable delivery slot. Rows are allocated in blocks, including upcoming deliveries. A public query is always capped at `floor((now - epoch) / 2650)`. The admin can move the epoch back one interval to release an extra ball. Manual advancement shifts the calculated timestamps as well.
3. On the edge, the clock advances even with no open sockets. If a worker is idle for several cycles, the next request materializes any missing log blocks. No permanent timer or third-party cricket feed is required. The standalone process also runs an active timer. The deterministic loop keeps the demo repeatable. A real competition would need unpredictable, authoritative results.
4. The client loads the current game's state, then opens /ws with its last seq. The server registers the subscriber first, captures a high-water mark, reads `last < seq <= mark` in ascending pages and holds newer messages in a temporary queue. It drains the queue through the same sequence check. Duplicate numbers are discarded. A gap closes the stream and triggers recovery. GET balls uses a fixed cutoff and streams JSON in 256-row chunks.
5. A concrete race illustrates the ordering. A fan has 71. At subscription, the log is at 74. While 72, 73 and 74 are being replayed, 75 arrives. The fan receives 72, 73, 74 and then 75. A simultaneous duplicate of 74 cannot advance the cursor.
6. For a gap longer than one full match, historyReader reads the complete ordered fixture from D1 once. Each persisted sequence points to slot (seq − 1) modulo 247. Both REST and WebSocket replay reuse this mapping in small pages. The watermark, timestamps, game and prediction windows are computed for each absolute sequence. This optimisation assumes an immutable repeating fixture. Arbitrary real matches need paged reads of the actual stored events.
6. WebSocket interruption triggers backoff and a REST catch-up. A watchdog checks for a stalled feed. A full page reload hydrates a fresh current-game snapshot. A service worker caches a separate offline page which reads only the last saved ball list. Chat and auth responses are excluded from that cache.

**Latency decision.** The first edge implementation waited for SQL before broadcasting. A public run exceeded the target. The current implementation fetches 16 scheduled rows at a time, starts refilling with 6 remaining and compares the clock before each send. Slow chat reads, model calls and leaderboard queries stay off this timer. The cursor gates all externally visible deliveries. The SQL database remains the recovery source.

## Data model

| Relation | Key and useful fields | Guarantee |
| --- | --- | --- |
| clock | id, epoch, written | Shared release clock and preallocation watermark |
| deliveries | slot, data, ai, claimed | Recorded outcome, score snapshot and cached provider choice |
| balls | seq, slot FK | Globally ordered log using a normalized repeating payload |
| users | id, unique email, name, password, role | Fan by default. Role comes from storage. |
| sessions | digest, uid, expires | Random bearer credential, only its digest stored on the server |
| predictions | unique(game, innings, over, uid), start, finish, bucket, points, actual | A single pick and idempotent settlement |
| messages | id, uid, match, text, ts | Indexes on (uid, ts) and (match, id) |
| limits | key, window, n | Fixed windows for expensive operations |

The simulator, log and picks target a single match. If additional match IDs are introduced, make the sequence, clock, leaderboard and unique keys match-scoped in a migration before accepting other IDs.

## Predictions and fan chat

A pick can address only the advertised next over. The server computes its start and finish from the fixture. The insert checks the SQL clock at write time and has a unique key, so even concurrent requests cannot produce two picks. A wide can lock an over. The sixth legal delivery completes it. Settlement reads the completed over's total including extras, calculates a bucket and updates only rows with NULL points. The scoring vector is 10 for the exact index, 3 for distance one, 0 for distance two. Standings sum settled picks across game loops. Reading the leaderboard also catches up missed settlements.

Messages pass length checks and moderation before an atomic conditional insert counts the sender's rows in the previous ten seconds. A rejected message gets 422 and is never broadcast. A sixth accepted attempt inside the window gets 429. Chat IDs allow deduplication between the HTTP reply and the socket event. The UI shows a bounded recent chat history. Chat has a different cursor from the no-gap ball replay.

## Authentication and model boundaries

- Fan passwords use a per-account random salt and six chained Web Crypto PBKDF2-SHA256 passes of 100,000 iterations with distinct pass salts. This is a runtime compatibility choice. The server issues a random 32-byte opaque token, checks the current role on each request and expires sessions after 24 hours. Logout deletes the token digest. The browser stores the token locally. An XSS issue could expose that token. A production web session should consider HttpOnly cookies, CSRF controls and session rotation while keeping the required bearer API.
- Admin email and password are private host settings. A role submitted in a signup payload is ignored. The admin address must be reserved before fan registration. Missing or short admin settings leave admin bootstrap disabled.
- The answer pipeline maps supported questions to statistics using patterns and a conservative character-trigram similarity classifier. Ambiguous, speculative and unsupported requests get a refusal. Named batters require one unique recorded match. The answer renderer reads the current log, computes a fact, and includes the snapshot seq. A generic top-scorer question compares both recorded innings. Other totals default to the current batting side unless a team is specified.
- An optional language model can classify an intent, block abuse or choose among approved calls and summaries. Only allowlisted IDs pass validation. Arbitrary text and numbers from the model are discarded. Network errors and timeouts fall back to local processing. The provider may receive submitted chat text, questions or simulated ball data when enabled. Never send it tokens or credentials.
- The CPU model generates each of the 247 lines with a token grammar built from that ball alone. A test checks each line against its permitted phrases. The runtime reuses these results as llm-cache. Signed-in and guest fans see the same line, including on replay. A new fixture must have its own regenerated cache.
- Model inference is isolated in a separate Node service. Only a server holding its private bearer key can use it. Local patterns and Naive Bayes catch clear abuse. The small model has a veto on ambiguous harassment. Common cheers bypass this veto because the model sometimes mislabels them. A busy or sleeping service cannot stop the live feed.
- The service worker fetches the offline scorecard at installation. The host redirects the HTML route. Caching a fresh HTML response without redirect metadata makes offline navigation work in Chromium. Live endpoints and bearer credentials stay outside the cache.

## Two instances and the 100,000-fan question

The standalone test uses two independent Node listeners with a shared local SQLite file and one Redis instance. Each process can observe the clock. A short-lived Redis SET NX claim elects one publisher per seq. Subscribers forward the event to local fans. Chat and manual clock changes also send refresh notices. If Redis misses a message, SQL replay and the timer still recover. SQLite sharing here is same-host only. Never mount independent files on two hosts and expect a consistent match.

At 100,000 fans, a per-socket SQL read loop is the first thing to remove. A 1 KB event sent to 100,000 people every 2.65 seconds is about 38 MB/s of payload before TLS and protocol overhead. Reconnect storms add replay work. A production design would use one authoritative scorer per match, transactional event storage in Postgres, distributed fan-out via a durable stream, a bounded replay ring per gateway and a CDN for cold snapshots. Gateways should shed slow connections with resumable cursors, jitter retries, cap per-user queues, and coalesce leaderboard updates. Track p95/p99 release-to-receipt, event-loop delay, queue size, replay gaps, publish lag and provider failure rates. These are proposed scale changes, not benchmarked capacity.

## What happens when the match tab closes?

1. Guests can use foreground alerts. Signed-in fans can grant browser permission and post their push subscription to the demo push endpoint. The server validates the HTTPS push host and device keys. A hash of the endpoint identifies one device. The subscription stays server-side in wicket_alerts with the fan ID, expiry and last observed sequence.
2. The Worker asks the existing Node service to wake up. A shared server credential protects both directions. The Node timer asks the Worker for the next deadline. Neither an open tab nor a model response drives delivery. No wake loop runs when there are no subscriptions.
3. The Worker reads the D1 clock. It considers only the last eight released balls. An atomic conditional update claims a wicket once per eligible device. Web Push uses VAPID and aes128gcm. The push event and foreground alerts share the same notification tag. The browser controls final display.
4. A fan can stop early. The window expires in ten minutes. Expired rows are removed on dispatch or the next signup for alerts. Gone endpoints are removed on 404 or 410. The timer retries a failed callback three times and checks for active subscriptions on startup. A failed device send after a claim may be lost. At higher scale use a durable delivery queue and bounded retries.

## Common question cache

Only prompts on a fixed list can enter intent_cache. A model result must agree with the supported topic before it is stored. Cache hits bypass inference and still read the current innings. A stale topic, provider timeout or missing cache cannot supply a score. The scorecard code calculates all numbers and refuses unknown facts.
