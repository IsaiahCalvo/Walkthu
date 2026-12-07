# Watch window 4, cycle 5 — Home search 100 sequential RPCs (#840)

`origin/master` still `e2712a0f`. Nightly **0** of that SHA; last READY `qa-evidence` `75961e30`. #811 still draft 04:41. Leftover `walkthrough` **CANCELED** on watch-34 `603fc670` (`dpl_4o8ijiubg79Ng3nRQxvGqgi9SYcJ`). Nothing in #759–#868 to close.

## Code

Default Home list: **one** `get_walkthrough_home_summary` RPC (`p_limit` 51), then three parallel reads (PDF rasters, delete perms, `page_order` rotations) and per-row signed URLs for non-PDF thumbs.

Search only hits the server when `q` is non-empty **and** `hasNextPage` (more than 50 walks). Client debounce is **100 ms** per keystroke (`home-tab-content.tsx`). The Function then loops `MAX_SEARCH_SCAN_BATCHES = 100` sequential RPCs of **101** rows, JS `name/address.includes`, until 50 matches. Worst case **10,100** rows in one isolate.

Live unsigned dummy `walkthru-ey6.pages.dev` (4 hits; `requireUser` 307 before the RPC loop):

| Path | HTTP | First | Warm median |
| --- | ---: | ---: | ---: |
| `/` static | 200 | 132 ms | **48 ms** |
| `/api/walkthroughs/home` | **307** `/auth` | 357 ms | **61 ms** |
| `/api/walkthroughs/home?q=test` | **307** `/auth` | 294 ms | **49 ms** |

The 100-RPC cost is after login, so unsigned TTFB does not show it. Do not close #840. Cheapest: `ilike` on `name`/`address` in one RPC, or `q` on `get_walkthrough_home_summary`.

Raw: `watch-35-home-search.json`.
