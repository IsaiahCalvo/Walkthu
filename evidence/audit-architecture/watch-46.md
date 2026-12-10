# Watch window 6 cycle 2 — Realtime / websocket (pulled forward)

Isaiah asked for the silent 1,000-row cap as data loss, then this probe. `origin/master` still **`29e3048e`**. Nightly READY of that SHA. No live sign-in.

`#803` already covers the cap. Today's numbers are on that issue (1,200 unbounded / 1,000 with `limit 1000` / **200 nodes dropped**). Do not file a duplicate.

## Channels per open walk

Only `.channel(` on `origin/master` is `comments-store.ts`. `getClient()` is a singleton. Heartbeat is the supabase-js default (`HEARTBEAT_INTERVAL` **25 s** in `@supabase/realtime-js@2.110.0`). Walkthru does not override `heartbeatIntervalMs`.

| Screen | Realtime channels | Websocket |
| --- | ---: | --- |
| Home | **0** | none |
| Walk open, Comments rail not shown | **0** | none |
| Walk open, Comments rail shown once (`isActive \|\| ?comment=`) | **1** `postgres_changes` on `annotation_comments` | **1** |
| Leave Comments rail, walk still open | still **1** (`useComments` does not `stopComments` when `enabled` goes false) | same socket |
| Two walks open, Comments started on both | **2** topics | **1** socket |
| Close the walk tab | **0** (`stopComments` in `closeWalkthroughViewer`) | idle / unused |

Topic is `annotation-comments:${walkthroughId}:${Math.random()…}` — every attach is a new topic. `removeChannel` is fire-and-forget.

## Idle messages per minute

Signed-out Home `walkthru-ey6.pages.dev`, 36 s wait: **0** websocket created, **0** frames. Matches Home = 0 channels.

| Path | Interval | Messages / min | Kind |
| --- | ---: | ---: | --- |
| Supabase heartbeat (only after Comments start) | **25 s** | **2.4** | websocket |
| `postgres_changes` while idle | — | **0** | no rows |
| Transcription job poll | **4 s** | **15** | HTTP Function, #769 |

## Tab sleep / wake

Replica of `HIDDEN_PAUSE_GRACE_MS = 15_000` (no live socket):

- Hide **&lt; 15 s**, 10 times: **0** attach / **0** detach.
- Hide **≥ 15 s**, 10 times: **10** LEAVE + **10** JOIN (one pair per wake, new random topic + HTTP comments `limit 5000`). Not a storm.
- Socket drop while visible: `reconnectAfterMs` 1 s → cap **60 s** visible / **120 s** hidden, jitter after the cap (visible wait can be **75 s**, hidden **150 s**). Slower than the cap, not faster.

Raw: `watch-46-realtime.json`.
