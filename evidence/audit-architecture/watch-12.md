# Watch window 2, cycle 2 — Realtime / websocket

`origin/master` still `e2712a0f` (2026-12-07 05:12 UTC, #732 phone layout). Nightly still **0** deployments for that SHA. Latest READY still `qa-evidence` (`75961e30`). #811 still open (draft, 04:41). No #759–#839 close.

No live sign-in. Counts from source + supabase-js defaults. Heartbeat interval is not overridden in Walkthru.

## Channels per open walk

| Screen | Realtime channels | Websocket |
| --- | ---: | --- |
| Home | **0** | none (comments-store never starts) |
| Walk open, Comments rail not shown | **0** | none |
| Walk open, Comments rail shown once (`isActive \|\| ?comment=`) | **1** `postgres_changes` on `annotation_comments` (`event: *`, filter `walkthrough_id=eq.…`) | **1** (comments-store `getClient()` singleton) |
| Leave Comments rail, walk still open | still **1** (`useComments` does not call `stopComments` when `enabled` goes false; `startComments` is once-per-walk) | same socket |
| Close the walk tab | **0** (`stopComments` in `closeWalkthroughViewer`) | socket idle / unused |

Only `.channel(` in the web app is `comments-store.ts`. Channel topic is `annotation-comments:${walkthroughId}:${Math.random()…}`, so every attach is a new topic. `removeChannel` is fire-and-forget (`void`).

## Idle messages per minute

| Path | Interval | Messages / min | Kind |
| --- | ---: | ---: | --- |
| Supabase heartbeat (`CONNECTION_TIMEOUTS.HEARTBEAT_INTERVAL`) | **25 s** | **2.4** frames / socket | websocket, only while comments have started |
| `postgres_changes` while idle | — | **0** | no rows |
| Transcription job poll (`AI_JOB_POLL_INTERVAL_MS`) | **4 s** | **15** | **HTTP Function**, #769, only while a job is `isActive` |
| Local 2 s sync badge | 2 s | local only | IndexedDB / localStorage, not a Function |

Home idle (watch-4 heap) already showed **0** network after bootstrap. That matches: Home never opens this socket.

## Tab sleep / wake

Comments (`HIDDEN_PAUSE_GRACE_MS = 15_000`):

1. Hide **&lt; 15 s**: timer cancelled, channel stays. **0** reconnects.
2. Hide **≥ 15 s**: detach (LEAVE old random topic). Wake: attach a **new** random topic + `load()` (`select` comments **limit 5,000** + people RPC + `getUser`). **1** JOIN + **1** HTTP comments fetch. Not a storm.
3. Socket drop while visible: `reconnectAfterMs` exponential 1 s, 2 s, 4 s, … cap **60 s** visible / **120 s** hidden, jitter 0.75–1.25. Jitter is applied **after** the cap, so a visible wait can be **75 s** and a hidden wait **150 s**. Slower than the cap, not faster.

Other wake work (HTTP, already filed):

- Asset signed-URL refresh tick on `visibilityState === "visible"` (#814). Cooldown **30–60 s**.
- Other-device recording list once on wake (no timer).

## Reconnect delay table (copied formula)

See `watch-12-realtime.json`. Visible attempt 1: 1.00–1.25 s. Attempt 7+: raw 60 s, jitter 45–75 s. Hidden attempt 8+: raw 120 s, jitter 90–150 s.

## Verdict

No reconnect storm. Do not close #769: the 4 s transcription poll is still ~**6×** the idle websocket heartbeat while a job runs, and it hits Pages Functions. Realtime at 10/100 DAU is one extra concurrent connection per comments-using tab; Pro Realtime quota is not the spend.

No new issue this cycle. Top-15 unchanged.
