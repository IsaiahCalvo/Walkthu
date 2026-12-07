# Watch window 3, cycle 3 — two-tab Node outbox race (#816)

`origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA (`qa-evidence` `75961e30` latest READY). #811 still open (draft, 04:41). Nothing in #759–#839 to close.

Probe: two Chromium tabs on local `/try` (`40c870b8`), same origin, same `keepPendingNode` read-modify-write as `node-outbox.ts` (`walkthru:pending-nodes:`). 40 Nodes per tab. Then the recording `navigator.locks` helper on the same two tabs.

## Race vs sequential

| | Expected | Kept | Dropped |
| --- | ---: | ---: | ---: |
| Two tabs at once (146 ms) | 80 | **53** | **27 (34%)** |
| Sequential (A then B) | 80 | **80** | 0 |

Both tabs then saw the same 53 ids (33 from A, 20 from B). Last-write-wins. `flushPendingNodes` only dedupes **inside one tab** (`running` Map).

## Recording already has a lock; Nodes do not

`claimRecordingTab` uses `navigator.locks.request("walkthru-recording:"+id, { ifAvailable: true })`. On these two tabs: first held, second got **null**. `node-outbox.ts` / `node-change-outbox.ts` / `comments-store.ts` do not call `navigator.locks` (grep).

Do not close #816. Cheapest fix is the same lock name around `readAll`/`writeAll` (or `BroadcastChannel` merge). **0 KiB** product.

Raw: `watch-23-outbox.json`.
