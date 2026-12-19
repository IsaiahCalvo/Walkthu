# Watch window 49 cycle 8 — Home search 100 sequential RPCs (#840)

`origin/master` still **`e3b9e553`** (#1129 KAL-953 Fit page). Nightly latest listed READY of `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED** (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still **`app-CWmCmblv.js`** (**744,866 B / 226,042 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. Fast 3G first control last **5,688 ms** (watch-482). `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium still in the deploy
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest Function, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,688 ms** on `app-CWmCmblv.js` (watch-482)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): cmaps 404 no-store
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-484`) last jsonl sample **2,382 s** (~39.7 min): heap **8.94 MB**, DOM **978**, listeners **853**, documents **12**, net **65**. Frozen vs idle-511s (same **8,940,244 B**). t8→this peek heap **+13,280 B**, DOM **−6**. Harvest ~14:20 UTC. Do not reuse dead `walkthu-heap-474`.

Leftover `walkthrough` latest listed watch-484 `612eee4f` **CANCELED** (`dpl_9eScexEQfhczjtcviZZ2YmmCSpF7`). Watch-485 `c036be0b` leftover never listed. Current master leftover `e3b9e553` **CANCELED** (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`). Last READY `956bcf95`. #763 stays open.

## Search loop (`list.ts` on `origin/master` `e3b9e553`)

Still `MAX_SEARCH_SCAN_BATCHES = 100` (`apps/web/src/lib/walkthrough-read-model/list.ts:12`). Filtered Home still calls `get_walkthrough_home_summary` sequentially with **no SQL `q`**. JS filter on `name` / `address`. Default unfiltered Home is **1 RPC**. PDF raster thumbs / `page_order` extras are still on the page; they do **not** add `q` to the RPC. Client debounce still **100 ms** (`upload/home-tab-content.tsx:364` on `origin/master`).

PGlite 200-walk seed:

| | Calls | Rows touched | Wall |
| --- | ---: | ---: | ---: |
| Search miss (`q` never matches) | **2** | 201 | **4 ms** |
| Code cap | **100** | 10,100 | — |

The 200-walk seed stops after 2 pages. A 10k-walk account still pays up to **100 sequential HTTP RPCs** per keystroke.

## Live unsigned

| URL | HTTP | TTFB |
| --- | ---: | ---: |
| `GET /?q=foo` (SPA HTML) | 200 | first **65 ms**, later median **52 ms** |
| `GET /api/walkthroughs/home?q=test` | **307 /auth** | first **250 ms**, later 258–307 ms, median later **294 ms** (n=6) |
| static `/` | 200 | first **54 ms**, later median **69 ms** |

Do **not** close #840. Cheapest: `ilike` on `name`/`address` in one RPC, or `q` on `get_walkthrough_home_summary`.

Raw: `watch-486-search.json`, `watch-486-unsigned.json`
