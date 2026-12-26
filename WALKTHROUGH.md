# Krikbuzz Live · Hrushikesh ka 20-minute walkthrough

## Public link aur MERN code ka farq

[Public demo](https://krikbuzz-live-hrushikesh.antiquecord8.chatgpt.site) dikhate waqt `edge-demo` folder kholo. React dono versions mein hai. Public request `edge-demo/server/edge.mjs` mein jaati hai. Cloudflare Worker aur D1 database iska backend hain. `server/db.mjs` mein clock ka start time aur 2,650 ms ka interval current sequence decide karte hain. Replay mein pichhle sequence ke baad ki deliveries milti hain. `server/feed.mjs` aage ki balls padhta hai aur unko scheduled time par bhejta hai. `server/auth.mjs` mein opaque Bearer tokens hain. Public Ask mein SmolLM2 question ka topic choose karta hai. Answer ke saare numbers server recorded balls se calculate karta hai. Tab khula ho tab wicket alerts milte hain.

### Public demo par ye chaar cheezein dikhao

1. **Reconnect.** Browser ka last sequence 71 hai. Server pe 74 aa chuka hai. Socket pehle register hota hai. 72, 73 aur 74 replay hote waqt agar 75 aaye, use queue mein rakhte hain. Replay poora hote hi wohi sequence check 75 ko aage bhejta hai. Code `edge-demo/server/feed.mjs` mein hai.
2. **Slow replay.** Pehle har page par database query chalti thi. Match ki 247 delivery slots repeat hoti hain. Ab long replay mein ek baar stored fixture padhte hain. `(seq - 1) % 247` se slot milta hai. Absolute sequence aur time alag rehte hain. Ye trick tabhi sahi hai jab fixture repeat ho.
3. **AI ka guardrail.** `inference.mjs` model ko sirf us ball ke allowed phrases se line banane deta hai. 247 lines pehle generate hoti hain. Live Ask mein topic milta hai, jaise top scorer. Model ke likhe numbers screen par nahi jaate. `edge-demo/src/stats.js` batter ke runs jodta hai. Agar model busy hai, source label scorecard dikhata hai. Unsupported sawaal par refusal milta hai.
4. **Bug jo mila.** Hosting par /offline.html redirect ho kar /offline banta tha. Browser offline navigation ke liye redirected response reject kar raha tha. Service worker ab HTML ko fresh response mein cache karta hai. Regression test do baar offline reload check karta hai.

**Model so gaya toh?** Score aur replay D1 se chalte rehte hain. Common sawaal ka verified topic save hota hai. Har request mein latest balls se runs calculate hote hain. Unsupported sawaal par app guess nahi karta.

**Tab band hai toh?** Sign-in ke baad fan 10 minute ki permission deta hai. Node timer ko sirf agle wake-up ka time milta hai. Worker database se wicket confirm karta hai aur us device ka last sequence update karta hai. Encrypted push ko service worker dikhata hai. Browser permission aur network par final delivery depend karti hai.

**Practice.** Khud test chalao. Bina notes dekhe explain karo ki wide par score badhta hai, legal ball count kyun nahi badhta, aur usi wide par prediction lock kaise lagta hai. AI assistance aur apni testing ke baare mein honestly batao.

**Neeche ka walkthrough MERN version ka hai.** Isko laptop se run karo. Root ke `server` folder mein Express, MongoDB transactions aur JWT hain. Dono ka API contract same hai. Interview mein jis version ka demo do, usi ke files kholo. Public site ki latency ko CI ke local test results se alag batao.

## Pehle khud run karo

Node.js 24 install hone ke baad terminal mein us folder ko kholo jahan `package.json` hai. `npm ci` aur phir `npm run dev` chalao. Browser mein http://127.0.0.1:3000 kholo. Pehli baar MongoDB download hoga. Test fan ke liye `fan@example.test` aur `CricketDemo24!` sirf local automatic database mein kaam karte hain.

## Interview mein demo ka order

| Time | Screen par kya dikhana hai | Kaunsi file kholni hai |
| --- | --- | --- |
| 0–2 min | Live score, ball number, sixes aur wickets | `src/App.jsx`, `src/Match.jsx` |
| 2–5 min | Ek ball ka score kaise badalta hai | `server/cricket.mjs`, `server/match.js` |
| 5–8 min | Footer mein Connection test chalao aur replay samjhao | `server/hub.js`, `src/live.js` |
| 8–11 min | Do tabs se ek hi over predict karo | `server/predictions.js`, `server/models.js` |
| 11–13 min | Chat, 422, rate limit aur fan/admin | `server/chat.js`, `server/auth.js` |
| 13–16 min | Top scorer, phir future question | `server/ai/ask.js`, `src/stats.js` |
| 16–18 min | Offline reload aur test results | `public/sw.js`, `test/contract.test.mjs` |
| 18–20 min | 1 lakh users par bottlenecks | `ARCHITECTURE.md`, `server/bus.js` |

## 30-second introduction

“Krikbuzz Live ek mobile-first cricket match centre hai. React scorecard dikhata hai. Express API login, prediction aur chat sambhalti hai. Server har 2 seconds mein simulated ball MongoDB mein save karke WebSocket se fans ko bhejta hai. Har ball ka ek increasing sequence number hai. Isse reconnect ke baad chhuti hui deliveries sahi order mein milti hain. Score aur player ke numbers recorded balls se calculate hote hain.”

## File se file tak code samjho

1. `server/index.js` environment settings padhta hai. Dev mode mein tumhare laptop par alag MongoDB chalta hai. `server/app.js` ek hi HTTP server par React, REST aur WebSocket jodta hai.
2. `server/models.js` mein schema batata hai ki document ke andar kaunse fields store honge. Unique index ka matlab hai database same combination dobara save nahi karega.
3. `server/cricket.mjs` mein har character ek delivery hai. `W` wicket, `w` wide, `n` no-ball aur digit bat se bane runs hain. Simulator dono innings ke liye player aur score update karta hai.
4. `server/match.js` mein `advance` clock update, ball save aur over ke points ek transaction mein karta hai. Koi step fail hua to sab changes rollback honge.
5. `server/live.js` mein `play` pehle commit ka wait karta hai. Phir `publish(ball)` hota hai. LLM, notification aur report background mein chalte hain.
6. `server/hub.js` mein `join` naye fan ko queue deta hai. `send` duplicate skip karta hai. `broadcast` connected fans tak event pahunchata hai.
7. `src/live.js` ka `useLive` hook shuru mein snapshot leta hai. WebSocket se ball aane par React state update hoti hai. `useEffect` cleanup purana socket aur timer band karta hai.
8. `src/components` mein `Ask`, `Account`, `Alerts`, `Chat`, `Leaders` aur `Predict` apna form ya panel sambhalte hain. `src/stats.js` se UI aur backend ek hi calculation use karte hain.

## Panel ke important sawaal

**Fan ka network gaya to kya hoga?**

Maan lo last ball 100 thi. Server par 101, 102, 103 aa gayi. Client `/ws?matchId=demo&since=100` bhejta hai. Server pehle fan ko register karta hai, phir MongoDB se 101–103 padhta hai. Beech mein 104 aaye to queue mein rukti hai. Pehle 101–103, phir 104, uske baad live 105 milti hai. Duplicate ka seq purana hoga, isliye skip ho jayega.

**Over 10.5 aur run rate ka kya relation hai?**

10.5 overs ka matlab 10 × 6 + 5 = 65 legal balls. Maan lo 90 runs hain. Run rate 90 × 6 ÷ 65 = 8.31 hai. Wide se 91 runs aur 65 legal balls rahengi. Display abhi bhi 10.5 hi rahega.

**Ek hi fan ne do tabs se alag prediction ki to?**

User, match, game, innings aur over milkar unique index banate hain. Same combination do baar insert nahi ho sakta. Doosra request 409 dega. First ball aur pick same match document ko transaction mein update karte hain. Ball pehle commit hui to prediction retry mein naya seq milega aur purana over lock ho chuka hoga. First delivery wide ho tab bhi lock hoga.

**8 runs aaye to points kaise milenge?**

6–10 ko 10. Dono neighbouring buckets ko 3. Agar 12 runs aaye aur prediction 0–5 thi to dono buckets ke beech do steps hain, isliye 0. Calculation mein extras bhi aate hain.

**AI galat number bolne se kaise rukta hai?**

Question ka supported topic pehchana jaata hai. “Who is the top scorer?” ke liye `card` har batter ke `batRuns` jodta hai. Extras batter ko nahi milte. JavaScript runs compare karta hai aur answer mein snapshot ka seq deta hai. LLM ka random text answer mein direct nahi jaata. Unknown player, weather aur future prediction par refusal milta hai. Provider key ke bina local mode dikhta hai. Demo mein jo mode chal raha hai wahi batao.

**Agar model slow hua to ball ruk jayegi?**

Har ball mein pehle se grounded offline line hai. Broadcast ke baad optional LLM ko action aur result milte hain. Valid line aane par usi seq ka `commentary` event aata hai. Ye event ek aur ball nahi hai. Timeout ya naya claim hone par pehli line rehti hai.

**Role aur chat limit frontend se bypass ho sakte hain?**

Server signup par fan role set karta hai. JWT verify karta hai aur MongoDB se role padhta hai. Admin hone ka decision browser nahi leta. Chat mein pichhle 10 seconds ke accepted timestamps database mein hain. Paanch ho gaye to agla message 429. Abuse ko 422 milta hai.

**1 lakh fans pe pehle kya problem aayegi?**

Agar 1 KB ka event hai to har ball par lagbhag 100 MB data bhejna padega. Open sockets, network bandwidth aur reconnect reads pressure mein aayenge. Redis se multiple Node hubs tak ek ball pahunch sakti hai. Har hub apne clients ko bhejta hai. Recent balls cache karna, slow clients ke buffers limit karna aur leaderboard ko pehle se calculate karna next steps hain. 1 lakh ek estimate hai. Actual local load test mein 50 connections the.

**Kya AI use kiya tha?**

README ka AI usage log padho. Kis feature mein AI ne help ki, tumne kya run kiya, kya badla aur kya verify kiya, sirf wahi batao. Agar tum kisi function ko explain nahi kar pa rahe ho to us par breakpoint lagao. Submission declaration tabhi accept karo jab woh tumhare kaam ko sahi describe kare.

## 3 practice tasks

- `TICK` ko temporarily 2000 se 1800 karo, dev server restart karke effect dekho aur change undo karo.
- `test/cricket.test.mjs` mein 5, 6, 10 aur 11 runs wale cases padhkar pehle expected result bolo. Phir `npm test` chalao.
- Ek tab mein fan se predict karo, doosre mein usi account se same over choose karo. DevTools Network mein 409 check karo. Over khatam hone par leaderboard ke points samjhao.

In exercises se tum apne genuine changes aur tests explain kar paoge. Git mein sirf actual work ke commits rakho.
