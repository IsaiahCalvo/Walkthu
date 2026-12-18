# Watch window 40 cycle 2 — Realtime / websocket

`origin/master` still **`7efa49e2`** (#1124 KAL-953 phone engine plan tools). Nightly latest listed READY of `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED** (`dpl_7RDRUmRDVqgzVBLwEmkvs5CLSFRM`, ignored-build-step). Live Pages still `app-CezY70Fr.js` (**744,584 B / 225,873 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **282 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,181 ms** on old `app-BgyHRw60.js` (watch-382); not remeasured on `app-CezY70Fr.js`
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-389 `9cf83fd1` **CANCELED** (`dpl_2cLzc2FkcTkHhCnfx4zGxyTzptng`). Current master leftover `7efa49e2` **CANCELED** (`dpl_8xWFNakGnEkGeSjGJJ3kNKHQeVby`). Last READY `956bcf95`. #763 stays open.

## Channels per open walk

Still **one** `.channel(` site: `comments-store.ts`. `getClient()` is a singleton. Heartbeat is supabase-js default **25 s**. `HIDDEN_PAUSE_GRACE_MS = 15_000`. Poll still **4 s**. Comments HTTP still `.limit(5000)`.

| Screen | Realtime channels | Websocket |
| --- | ---: | --- |
| Home (signed-out, 36.3 s) | **0** | **0** created / **0** frames / **29** HTTP |
| `/try` walk shell (signed-out, 36.2 s) | **0** | **0** created / **0** frames / **28** HTTP / **0** `/ai-jobs` |
| Walk open, Comments rail shown once | **1** `postgres_changes` on `annotation_comments` | **1** |
| Two walks, Comments started on both | **2** topics | **1** socket |
| Nodes / presence / AI jobs | **0** | HTTP poll for jobs (#769) |

Topic name still `annotation-comments:${walkthroughId}:${Math.random()…}`. HTTP counts are up vs watch-380 (22) because live JS is `app-CezY70Fr.js` (more modulepreloads), not because a socket appeared.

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

Raw: `watch-390-realtime.json`
