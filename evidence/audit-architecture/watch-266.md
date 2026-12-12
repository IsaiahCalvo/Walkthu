# Watch window 27 cycle 8 — Home search 100 sequential RPCs (#840)

`origin/master` **moved** `9aef86ac` → **`648fb23a`** via `7c2952b2` (#1044 auth "or") and `648fb23a` (#1046 KAL-907: Walkthru Home copies Survey's Documents list). Nightly latest listed READY of `7c2952b2` (`dpl_961xn84ZkuYD9VA6Vh1GY8qdg7Jo`); `648fb23a` not listed yet. Live Pages now `app-BVp-G5_M.js` (**597,094 B raw / 177,958 B gzip9**; was `app-DR9LaSYY.js` 590,047 / 175,484). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. #1046 is not a fix for the search loop:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **249 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,176 ms** on previous `app-DR9LaSYY.js` (watch-262)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY; new SHA READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-264`) last jsonl sample **2,103 s** (~35.1 min): heap **8.08 MB**, DOM **958**, listeners **811**, documents **12**, net **50**. Flat vs t8 idle. t8→this peek heap **+8,960 B**, DOM **−6**. Node process still running. Harvest ~20:40 UTC.

Leftover `walkthrough` latest listed watch-264 `4426bffc` **CANCELED** (`dpl_F485m49gxVm8nLBD4LD7dYyybxqC`); watch-265 `9df718d3` not listed yet. Last READY `956bcf95`. #763 stays open.

## Search loop (`list.ts` on `origin/master` `648fb23a`)

Still `MAX_SEARCH_SCAN_BATCHES = 100`. Filtered Home still calls `get_walkthrough_home_summary` sequentially with **no SQL `q`**. JS filter on `name` / `address`. Status-filter branch remains even though Home tabs are gone. Default unfiltered Home is **1 RPC**. #1046 added `loadHomeExtras` (created_at / project / size) on the page; it does **not** add `q` to the RPC.

PGlite 200-walk seed:

| | Calls | Rows touched | Wall |
| --- | ---: | ---: | ---: |
| Search miss (`q` never matches) | **2** | 201 | **5 ms** |
| Code cap | **100** | 10,100 | — |

The 200-walk seed stops after 2 pages. A 10k-walk account still pays up to **100 sequential HTTP RPCs** per keystroke.

## Live unsigned

| URL | HTTP | TTFB |
| --- | ---: | ---: |
| `GET /?q=foo` (SPA HTML) | 200 | first **118 ms**, later 53–111 ms (median **69 ms**) |
| `GET /api/walkthroughs/home?q=test` | **307 /auth** | first **271 ms**, later 33–291 ms, median **154 ms** |
| static `/` | 200 | first **81 ms**, median **71 ms** |

Do **not** close #840. Cheapest: `ilike` on `name`/`address` in one RPC, or `q` on `get_walkthrough_home_summary`.

Raw: `watch-266-search.json`
