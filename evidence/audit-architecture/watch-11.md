# Watch window 2, cycle 1 — Supabase query audit (Home, walk open, Nodes list)

`origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. Latest READY still `qa-evidence`. #811 unchanged. No #759–#839 fix landed.

Engine: PGlite, made-up seed. 200 walks, 2,400 nodes, 4,800 photos, 5,000 transcript cues. Heavy walk `walk-1`: 1,200 nodes / 3,600 photos. No Docker / hosted Postgres.

## Home (default list)

`get_walkthrough_home_summary` is **one RPC**, cursor page of 51. Not an HTTP N+1.

| Query | ms | rows | plan |
| --- | ---: | ---: | --- |
| Fair count (51 walks, nodes+photos) | **3.9–8.3** | 51 | Hash join / aggregate |
| Extra `floor_assets` raster `IN` 50 | 0.23 | 0 | Seq Scan (no matching rasters in seed) |
| Extra `walkthroughs` `IN` 50 (page_order / org) | 0.30 | 50 | Index Only Scan |
| Copied CTE-for-CTE RPC shape | 3818 | 51 | Nested Loop — **PGlite planner, not claimed as production** |

Signing of Home thumbs is batched (`storage-urls.ts` microtask flush). Three extra round trips after the RPC (raster thumbs, delete perms, rotations). Fine.

## Home search (new)

`list.ts` does **not** pass `q` / `status` into SQL. It loops the same RPC up to **100** times (101 rows each) and filters `name` / `address` in JavaScript.

This seed (200 walks): **2** calls, 201 rows, **5 ms** local. Worst case in code: **100 sequential PostgREST RPCs** (10,100 walk aggregations) when the string matches nothing or only late pages.

No `name` / `address` index.

## Walk open

Same unbounded `details.ts` queries as #773 / #803. DB time is small; payload is not.

| Query | ms | rows |
| --- | ---: | ---: |
| nodes unbounded | 0.67 | 1,200 |
| media unbounded | 1.57 | 3,600 |
| notes unbounded | 0.74 | 1,200 |
| nodes one page (recommended) | 0.20 | 24 |

## Nodes list CSV

`GET /api/walkthroughs/[id]/node-list` calls `getWalkthroughDetails(..., full)` then `transcript_cues` **limit 20,000**. 5,000 cues: **6.2 ms**. Reloads the same unbounded walk payload.

Raw: `home-walk-nodes-explain.json`
