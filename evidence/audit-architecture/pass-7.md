# Pass 7 — RLS / indexes, Function cold start, storage orphans

Measured commit: `40c870b8` (product). `origin/master` HEAD: `ea1562ff` (favicon #731 only). No audit-arch fix PRs after `bf66a7a`.

PGlite (no Docker / supabase CLI / hosted Postgres on this VM). Wrangler 4.107.0 `pages functions build` + `pages dev dist` on `http://127.0.0.1:8799` with dummy `NEXT_PUBLIC_SUPABASE_URL`. No live sign-in.

## 1. RLS, indexes, EXPLAIN (1,200-Node seed)

KAL-326 still creates child-table policies as:

`private.current_user_can_write_walkthrough(walkthrough_id) or private.current_user_can_read_walkthrough(walkthrough_id)`

`auth.uid()` was wrapped in `(select …)` in 20260430200000. The walkthrough helpers were not turned into an `IN (SELECT …)` / join.

Storage SELECT/INSERT policies call `current_user_can_read_walkthrough_storage_object(name)`, which `EXISTS` on seven tables by `storage_path`. `media_assets` and `floor_assets` have **no** `storage_path` index. Transcripts / movement_paths / node-type icons already do.

PGlite seed: 9 walks, 1,840 nodes (1,200 on the audit walk), 4,240 media, 134 deleted photos, 8 other-owner walks.

| Query | Actual time | Rows | Plan |
| --- | ---: | ---: | --- |
| nodes + RLS helper | 1.28 ms | 1,200 | Index Scan `walkthrough_id` |
| nodes, policy dropped | 0.55 ms | 1,200 | Index Scan |
| nodes `page_index = 3` + RLS | 0.08 ms | 24 | Index Scan `(walkthrough_id, page_index)` |
| live media + RLS | 3.56 ms | 3,466 | Index Scan |
| purge 50 deleted paths, no extra indexes | 15.5 ms | 50 | Seq Scan deleted + hash join |
| same after adding `storage_path` + `deleted_at` indexes | 143.7 ms | 50 | Nested loop (PGlite planner regression) |

Table RLS is ~**0.7 ms** extra at 1,200 Nodes. Not the viewer bottleneck. Storage RLS per signed path is the expensive shape. Client details queries are parallel, not HTTP N+1; `mapMedia` batches `createSignedUrls`. `softDeleteOrphanMediaRows` is N+1 `storage.list` in cron.

FK indexes from phase 1 are present (`media_assets_node_id_idx`, `nodes_floor_id_idx`, …). `nodes_walkthrough_page_idx` already exists.

Raw plans: `explain-rls.json`.

Filed [#821](https://github.com/IsaiahCalvo/Walkthu/issues/821). Comments on #773, #762, #803.

## 2. Pages Function cold start and bundle

`wrangler pages functions build functions --outdir dist-functions`:

| File | Raw | gzip-9 |
| --- | ---: | ---: |
| `dist-functions/index.js` | **6,103,038 (5.9 MiB)** | **1,130,253 (1.13 MiB)** |

136,602 lines. Contains `pdf-lib` (320 hits) and `stripe` (909 hits). Cause: `functions/[[path]].ts` → `api-router.ts` statically imports every API module.

Cron Worker: `workers/cron/index.mjs` 596 B + `runner.mjs` 2,387 B (~1.6 KiB gzip together).

Local miniflare (not production Cloudflare isolate):

| Request | First | Warm |
| --- | ---: | ---: |
| `/manifest.webmanifest` (Function, 382 B) | **35.3 ms** | 1.9 / 2.2 / 3.8 ms (n=20 min/med/max) |
| `/api/internal/audio-cleanup` (401) | 3.8 ms (isolate already warm) | 3.1 ms |
| hashed `/assets/*.js` 146 KiB | 7.4 ms | — |

Wrangler “Ready on” ~5 s after compile. Production cold start not timed; expect slower than 35 ms for a 5.9 MiB isolate, not faster.

Filed [#820](https://github.com/IsaiahCalvo/Walkthu/issues/820). Comment on #759.

## 3. Storage orphans

Deletes keep bytes for undo. Cleanup is `/api/internal/audio-cleanup` at 03:00 UTC.

| Delete | Grace | Drain | Retried by cron loop? |
| --- | --- | --- | --- |
| Photo / Node media | 1 day | `list_purgeable_deleted_media_paths` **limit 50**, once per request | **No** |
| Audio recording | 28 h | tombstone batches of 25 | Yes |
| Whole walk | 28 h | ledger `object_names`, batches of 10 | Yes |
| Replaced floor PDF / preview | outbox | claim RPCs | Yes |
| R2 copy | on `storage.objects` delete | `sweepR2Copies` limit 500 | n/a (once per request) |

Walk delete **does** list present ledger objects (trigger on `storage.objects`). Photo-only delete does not get the retry loop.

Waste model (1.5 MiB originals from pass 5):

- Delete the 1,200-Node walk: ~**5.4 GiB** held **28 h**, then drained. Fine.
- Delete 3,600 photos, keep the walk: 50 files/night → **72 days** of ~5.4 GiB.
- Everyday 8 photos/user/day × 1-day grace: ~120 MiB (10 DAU) / ~1.2 GiB (100 DAU). Cheap.

Filed [#819](https://github.com/IsaiahCalvo/Walkthu/issues/819).

## 4. Master / Nightly

- `origin/master`: still `ea1562ff` (favicon #731). Product files for these findings match `40c870b8`.
- Vercel `walkthrough` / `master` `ea1562ff`: **CANCELED** (Ignore Build).
- Vercel `walkthu-nightly`: newest 8 deploys all **READY** on `qa-evidence` (including `d216b815` pass-6). None are `master`.
- No Claude audit-arch fix after `bf66a7a`. Nothing re-measured as fixed. Nothing reopened.

Comment on #817.

## Filed this pass

- [#819](https://github.com/IsaiahCalvo/Walkthu/issues/819) photo purge 50/night
- [#820](https://github.com/IsaiahCalvo/Walkthu/issues/820) 5.9 MiB Function bundle
- [#821](https://github.com/IsaiahCalvo/Walkthu/issues/821) Storage RLS 7-table helper / missing path index
