# Watch window 27 cycle 2 — Realtime / websocket

`origin/master` **moved** `7ac3826c` → **`7a03a54a`** (#1043 privacy page last-updated date). Live Pages now `app-DR9LaSYY.js` (**590,047 B raw / 175,484 B gzip9**). Home still modulepreloads editor + pdfjs. Nightly latest listed READY is still `ddd6300d` (`dpl_4VEq18T1B67Dh7ZenJB1HU8xWAbG`). `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. #1043 is privacy-page copy, not a table fix:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **392 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,175 ms** on `app-B0Zvs1pa.js` (watch-252)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-259 `fe42177c` **CANCELED** (`dpl_ApW6KgoBBVuad6nzYERC6uZzirmN`). Last READY `956bcf95`. #763 stays open.

## Channels per open walk

Still **one** `.channel(` site: `comments-store.ts`. `getClient()` is a singleton. Heartbeat is supabase-js default **25 s**. `HIDDEN_PAUSE_GRACE_MS = 15_000`. Poll still **4 s**.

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
| --- | ---: | ---: | ---: |
| Signed-out Home / `/try` | 36 s observed | **0** | no websocket |
| Supabase heartbeat (only after Comments start) | **25 s** | **2.4** | websocket |
| Transcription job poll | **4 s** | **15** | HTTP Function, #769 |

## Tab sleep / wake

Replica (no live signed-in socket):

- Hide **< 15 s**, 10 times: **0** attach / **0** detach.
- Hide **≥ 15 s**, 10 times: **10** LEAVE + **10** JOIN (one pair per wake). Not a storm.
- Socket drop: `reconnectAfterMs` 1 s → cap **60 s** visible / **120 s** hidden.

No new issue. #827 stays the missing **nodes** channel. Do **not** close #769.

Raw: `watch-260-realtime.json`
