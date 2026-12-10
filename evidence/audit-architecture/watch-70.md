# Watch window 8 cycle 2 — Realtime / websocket

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **38 ms** warm
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#818](https://github.com/IsaiahCalvo/Walkthu/issues/818): partial from watch-60; path-filter not landed

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

## Channels per open walk

Still **one** `.channel(` site: `comments-store.ts`. `getClient()` is a singleton. Heartbeat is supabase-js default **25 s**. `HIDDEN_PAUSE_GRACE_MS = 15_000`. Poll still **4 s**.

| Screen | Realtime channels | Websocket |
| --- | ---: | --- |
| Home (signed-out, 36 s) | **0** | **0** created / **0** frames / 22 HTTP |
| `/try` walk shell (signed-out, 36 s) | **0** | **0** created / **0** frames / 22 HTTP / **0** `/ai-jobs` |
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

Signed-out `/try` idle: **0** `/ai-jobs` requests.

## Tab sleep / wake

Replica (no live signed-in socket):

- Hide **&lt; 15 s**, 10 times: **0** attach / **0** detach.
- Hide **≥ 15 s**, 10 times: **10** LEAVE + **10** JOIN (one pair per wake). Not a storm.
- Socket drop: `reconnectAfterMs` 1 s → cap **60 s** visible / **120 s** hidden.

No new issue. #827 stays the missing **nodes** channel. Do **not** close #769.

Leftover Vercel `walkthrough` CANCELED on watch-69 `be7d42b6` (`dpl_CVwqeJVD4x7ew9R6CP2KHi6wUD4d`).

Raw: `watch-70-realtime.json`
