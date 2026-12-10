# Watch window 6 cycle 12 — Realtime / websocket

`origin/master` still **`29e3048e`**. Nightly READY of that SHA (`dpl_4W8Qpp1yWLqnhb5GynAGr4zpHmg5`). `qa-evidence` Nightly **BLOCKED**. Live Pages `app-B0Zvs1pa.js`. No live sign-in. No product PR.

Nothing in #759–#891 to close this tick:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` still **4,626,775 B**
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): `/manifest.webmanifest` **473 B**, Function TTFB **71 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` still **404 no-store**, TTFB **451 ms**

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

## Channels per open walk

Still one `.channel(` site: `comments-store.ts`. `getClient()` is a singleton. Heartbeat is supabase-js default **25 s**. Walkthru does not set `heartbeatIntervalMs`. `useComments` still starts the channel and never `stopComments` when `enabled` goes false; walk close does (`use-walkthrough-viewer-registry.ts`).

| Screen | Realtime channels | Websocket |
| --- | ---: | --- |
| Home (signed-out, 36 s) | **0** | **0** created / **0** frames |
| `/try` walk shell (signed-out, 36 s) | **0** | **0** created / **0** frames |
| Walk open, Comments rail shown once | **1** `postgres_changes` on `annotation_comments` | **1** |
| Two walks, Comments started on both | **2** topics | **1** socket |
| Nodes / presence / AI jobs | **0** | HTTP poll for jobs (#769) |

Topic name still `annotation-comments:${walkthroughId}:${Math.random()…}` — every attach is a new topic.

## Idle messages per minute

| Path | Interval | Messages / min | Kind |
| --- | ---: | ---: | --- |
| Signed-out Home / `/try` | 36 s observed | **0** | no websocket |
| Supabase heartbeat (only after Comments start) | **25 s** | **2.4** | websocket |
| `postgres_changes` while idle | — | **0** | no rows |
| Transcription job poll | **4 s** | **15** | HTTP Function, #769 |

`/try` idle: **22** HTTP, **0** `/ai-jobs` (no recording).

## Tab sleep / wake

`HIDDEN_PAUSE_GRACE_MS = 15_000`. Replica (no live socket):

- Hide **&lt; 15 s**, 10 times: **0** attach / **0** detach.
- Hide **≥ 15 s**, 10 times: **10** LEAVE + **10** JOIN (one pair per wake, new random topic + HTTP comments `limit 5000`). Not a storm.
- Socket drop: `reconnectAfterMs` 1 s → cap **60 s** visible / **120 s** hidden, jitter after the cap (visible wait can be **75 s**, hidden **150 s**). Slower than the cap, not faster.

No new architecture issue. #827 stays the missing **nodes** channel (this probe: comments-only). Do **not** close #769 (poll is still HTTP).

Raw: `watch-56-realtime.json`.
