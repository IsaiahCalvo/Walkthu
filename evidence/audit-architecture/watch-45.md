# Watch window 6 cycle 1 — Supabase query audit (Home, walk open, Nodes list)

`origin/master` still **`29e3048e`**. Nightly latest READY is that SHA (`target: production`). `qa-evidence` Nightly stays **BLOCKED**. Nothing in #759–#891 to close.

Engine: PGlite, made-up seed. 200 walks, 2,394 nodes, 4,794 photos, 5,000 transcript cues, 50 PDF rasters. Heavy walk `walk-1`: 1,200 nodes / 3,600 photos / 50 pages. No Docker / hosted Postgres. Indexes match product names (`nodes_walkthrough_page_idx`, `floor_assets_source_asset_id_idx`, `walkthroughs_home_cursor_idx`).

Raw: `watch-45-explain.json`.

## Home (default list)

`get_walkthrough_home_summary` is still **one RPC**, cursor page of 51. Not an HTTP N+1. Extra Home queries are batched.

| Query | ms | rows | plan |
| --- | ---: | ---: | --- |
| 51-walk page + hash-join node counts | **5.0** | 51 | Aggregate |
| 51-walk page + hash-join photo counts | **3.9** | 51 | Aggregate |
| Extra `floor_assets` raster `IN` 50 | **0.39** | 50 | Bitmap Heap Scan (`source_asset_id` index) |
| Extra `walkthroughs` `IN` 50 (`page_order`) | **0.09** | 50 | Index Scan |

Signing of Home thumbs is still batched (`storage-urls.ts` microtask flush). Three extra round trips after the RPC (rasters, delete perms, rotations). Fine.

## Home search — still #840

`list.ts` still does **not** pass `q` / `status` into SQL. It loops the same RPC up to **100** times (101 rows each) and filters `name` / `address` in JavaScript. No `name` / `address` index.

This seed (200 walks, miss): **2** calls, 201 rows, **5 ms** local. Worst case in code: **100 sequential PostgREST RPCs**.

## Walk open — still #773 / #803

| Query | ms | rows | plan |
| --- | ---: | ---: | --- |
| nodes unbounded | **0.65** | 1,200 | Index Scan |
| media unbounded | **2.25** | 3,600 | Index Scan |
| notes unbounded | **0.71** | 1,200 | Index Scan |
| nodes `limit 1000` (`max_rows`) | **0.95** | **1,000** | Limit — drops **200** nodes |
| nodes one page (`page_index = 0`) | **0.035** | 24 | Index Scan (`nodes_walkthrough_page_idx` exists) |
| Nightly suite-fields second unbounded nodes | **0.66** | 1,200 | Index Scan — extra HTTP round trip |
| page_locations | **0.05** | 50 | Bitmap Heap Scan |
| global `node_types` | **0.13** | 80 | Index Scan |

Postgres time is cheap. The cost is the JSON and the silent `max_rows = 1000` cap. `details.ts` still has no `.range()` / `.limit()` on nodes, notes, or media.

Pass 4 said “no page index”. Product already has `nodes_walkthrough_page_idx`; the old seed omitted it. Page-scope details would be **0.035 ms / 24 rows**, not a new index.

Nightly (`suite` beta) loads **all nodes a second time** for suite columns. Stable skips that. Comment on #773; not a new issue.

## Nodes list CSV

`GET /api/walkthroughs/[id]/node-list` still calls `getWalkthroughDetails(..., full)` then `transcript_cues` **limit 20,000**. 5,000 cues: **7.0 ms**. Reloads the same unbounded walk payload.

No new `[Audit-Arch]` issue this tick.
