# Watch window 37 cycle 2 — Realtime / websocket

`origin/master` still **`e3d5943d`** (#1047 hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages still `app-BgyHRw60.js` (**601,077 B / 178,867 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED** (`3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **277 / 418 / 296 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,189 ms** on `app-BgyHRw60.js` (watch-352)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` `live: false`. Latest listed watch-359 `05b6f238` **CANCELED** (`dpl_AAD5E4TihqQ7bEWTcqEycy32rLTG`, ignored-build-step). Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys. Watch-356–358 still not listed (Vercel coalesced). #763 stays open.

## Channels per open walk

Still **one** `.channel(` site: `comments-store.ts`. `getClient()` is a singleton. Heartbeat is supabase-js default **25 s**. `HIDDEN_PAUSE_GRACE_MS = 15_000`. Poll still **4 s**. Comments HTTP still `.limit(5000)`.

| Screen | Realtime channels | Websocket |
| --- | ---: | --- |
| Home (signed-out, 36.3 s) | **0** | **0** created / **0** frames / 22 HTTP |
| `/try` walk shell (signed-out, 36.2 s) | **0** | **0** created / **0** frames / 22 HTTP / **0** `/ai-jobs` |
| Walk open, Comments rail shown once | **1** `postgres_changes` on `annotation_comments` | **1** |
| Two walks, Comments started on both | **2** topics | **1** socket |
| Nodes / presence / AI jobs | **0** | HTTP poll for jobs (#769) |

Topic name still `annotation-comments:${walkthroughId}:${Math.random()…}`.

## Idle messages per minute

| Path | Interval | Messages / min | Kind |
| --- | ---: | ---: | --- |
| Signed-out Home / `/try` | 36 s observed | **0** | no websocket |
| Supabase heartbeat (only after Comments start) | **25 s** | **2.4** | websocket |
| Transcription job poll | **4 s** | **15** | HTTP Function, #769 |

## Tab sleep / wake

Replica (no live signed-in socket):

- Hide **< 15 s**, 10 times: **0** attach / **0** detach.
- Hide **≥ 15 s**, 10 times: **10** LEAVE + **10** JOIN (one pair per wake). Not a storm.
- Socket drop: `reconnectAfterMs` 1 s → cap **60 s** visible / **120 s** hidden.

No new issue. #827 stays the missing **nodes** channel. Do **not** close #769 / #827.

Raw: `watch-360-realtime.json`, `watch-360-recheck.json`
