# Krikbuzz Live architecture

This document covers the MERN implementation. The [public demo architecture](edge-demo/ARCHITECTURE.md) describes its Worker, D1 clock and per-connection delivery schedule.

```mermaid
flowchart TD
  UI["React client"] -->|REST| API["Express routes"]
  UI <-->|"WebSocket /ws"| Hub["Node hub"]
  API --> DB[("MongoDB replica set")]
  Clock["Simulator"] -->|transaction| DB
  Clock -->|after commit| Hub
  DB -->|ordered replay| Hub
  Hub <-->|optional| R["Redis Pub/Sub"]
  R <--> Other["Second Node hub"]
  Clock -->|after broadcast| AI["Grounded AI adapter"]
  API -->|Ask and moderation| AI
  AI -->|approved lines and reports| DB
  Clock -->|wicket| Push["Web Push"]
```

The only match is `demo`. A new database starts with 65 persisted historical balls. The two-innings fixture has 247 deliveries, including seven extras on illegal balls. Each completed loop increments `game`. The database sequence is absolute, starts at 1 and never resets. A restart resumes at the next delivery without manufacturing a burst of balls for time spent offline.

## Data model

| Collection | Stored facts | Constraint or read path |
| --- | --- | --- |
| users | name, email, bcrypt hash, role, token version, last accepted chat times | Unique lowercase email. Recheck role from MongoDB. |
| matches | singleton demo, seq, nextAt, revision | One document orders the clock and prediction writes. |
| balls | sequence, game, innings, delivery, extras, score, next over, timestamp, commentary and source | Unique `(matchId, seq)` supports sorted range reads. |
| predictions | user ID, display name, game, innings, over, start and finish sequence, bucket, actual runs, points | Unique `(matchId, userId, game, innings, over)`. Index on finish. |
| chats and counters | sequential ID, match, author, text and time | Unique `(matchId, id)`. Recent chat returns up to 80 messages. |
| reports | title and three computed highlights | Unique match, game and innings. |
| subscriptions | browser push endpoint and public subscription material | Unique endpoint. Remove expired endpoints on 404 or 410. |

## Follow one delivery

1. `server/cricket.mjs` builds a deterministic T20 fixture. Wides and no-balls add an extra and do not advance the legal-ball counter. The string 10.5 means 65 legal balls. Run rate uses runs × 6 ÷ legal balls.
2. `server/live.js` checks the next due time. `advance` in `server/match.js` conditionally updates that time, increments the sequence, inserts the ball and settles completed predictions inside a single MongoDB transaction. If two hubs race, one sees the new due time and does nothing.
3. Only the committing process publishes. `server/hub.js` immediately sends the score and an offline call. Commentary, summaries, push and leaderboard refresh run outside the transaction. A slow model cannot delay the next tick.
4. `src/live.js` applies the next contiguous sequence, deduplicates polling overlap and saves the current game in browser storage. Guest readers never receive password hashes or emails in the feed.

## Why reconnects stay ordered

```mermaid
sequenceDiagram
    participant Fan
    participant Hub
    participant MongoDB
    Fan->>Hub: Connect with since=100
    Hub->>Hub: Register fan with temporary queue
    Hub->>MongoDB: Read high watermark and rows 101 to 103
    Note over Hub: New delivery 104 waits in the queue
    MongoDB-->>Hub: 101, 102, 103 in order
    Hub-->>Fan: Replay 101, 102, 103
    Hub-->>Fan: Drain 104 and switch to direct delivery
    Hub-->>Fan: Live 105
```

The queue is installed before the first database read. A boundary ball can appear in both sources. The per-client last sequence filters duplicates. A gap closes the socket for a fresh replay. Large replays use 200-row pages and bounded buffering. HTTP history streams one JSON array in batches of 300. Redis is a fast signal. MongoDB supplies the durable history and each clock checks for missed ball sequences. Chat and ranking updates are refreshed on reconnect.

## Locking, scoring and moderation

Both a pick and the clock write the same match record inside transactions. A competing transaction retries with the latest sequence. A wide as the first delivery closes that over even though it adds no legal ball. Each pick records an absolute finish sequence. On the sixth legal ball `settle` updates only unsettled picks. Bucket distance 0 earns 10 points, distance 1 earns 3, distance 2 earns 0. The leaderboard aggregates settled picks across all demo games and returns the top 100.

Moderation uses local abuse checks followed by a constrained `block` or `allow` decision. The provider call holds no database lock. A transaction then keeps only timestamps inside the previous 10 seconds and rejects a sixth accepted send with 429. A separate transaction allocates the chat ID and stores the message before broadcast.

## Grounding and limits

- Each commentary prompt includes one delivery action and its result. The model can order or punctuate those phrases. The validator discards any new words, numbers and multiline replies. Accepted lines are cached in memory for identical fixture slots. The fallback library is keyed by the shot.
- Ask reads just the current game's persisted balls. Rules restrict supported intents and unique player lookups. A configured model classifies the question, and incompatible decisions are refused. JavaScript computes all numbers. The response includes its source and snapshot sequence. No model text becomes a numeric answer. This demo supports a limited English and Roman-script Hinglish vocabulary.
- After each innings, the report includes the leading batter, highest scoring over and boundary/extra counts. The model can select a wording variant. The numbers come from the same persisted rows.
- The simulator is intentionally repeatable, so it is possible to learn its outcomes. This is a demo with no real-money rewards. Production sport would use a trusted feed with corrections and event versioning.

## At 100,000 fans

Open socket memory, outbound bandwidth and reconnect reads grow with spectators. At an illustrative 1 KB per message, 100,000 fans need roughly 100 MB per ball before transport overhead. At a 2 s cadence that is about 50 MB/s. That estimate is not a benchmark. The shared prediction lock is a separate bottleneck during last-second writes.

Scale WebSocket hubs horizontally, publish once per match, monitor buffered bytes and disconnect slow readers with a replay cursor. Cache recent history and add reconnect jitter. Partition prediction writes by game and over, maintain materialized rankings and move AI and push to bounded retryable workers. Use an outbox for reliable secondary notifications. Track first-to-last delivery latency, replay lag, rejected sends, duplicate sequence count, provider errors and storage growth. A continuously running instance produces around 43,200 rows a day. Budget space for indexes and chat through the evaluation period. Keep historical rows available for replay.
