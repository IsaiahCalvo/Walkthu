# Watch window 44 cycle 8 — Home search 100 sequential RPCs (#840)

`origin/master` **`70b23b53` → `e3b9e553`** (#1129 KAL-953 Fit page after a fresh open, as Survey does). Nightly latest listed READY of `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED** (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages now **`app-CWmCmblv.js`** (**744,866 B / 226,042 B gzip9**; was `app-CvGg6GTN.js` **226,050 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. Fast 3G first control last **5,685 ms** on `app-CvGg6GTN.js` (watch-432). `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,685 ms** on `app-CvGg6GTN.js` (watch-432); live JS now `app-CWmCmblv.js` (**−8 B gzip9**)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-434`) last jsonl sample **2,043 s** (~34.1 min): heap **8.62 MB**, DOM **978**, listeners **853**, documents **12**, net **64**. Frozen vs idle-511s (same **8,622,356 B**). t8→this peek heap **+9,200 B**, DOM **−6**. Harvest ~23:21 UTC.

Leftover `walkthrough` latest listed current master `e3b9e553` **CANCELED** production (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`, ignored-build-step). Last READY `956bcf95`. #763 stays open.

## Search loop (`list.ts` on `origin/master` `e3b9e553`)

Still `MAX_SEARCH_SCAN_BATCHES = 100`. Filtered Home still calls `get_walkthrough_home_summary` sequentially with **no SQL `q`**. JS filter on `name` / `address`. Status-filter branch remains even though Home tabs are gone. Default unfiltered Home is **1 RPC**. PDF raster thumbs / `page_order` extras are still on the page; they do **not** add `q` to the RPC. Client debounce still **100 ms** (`home-tab-content.tsx:364` on `origin/master`).

PGlite 200-walk seed:

| | Calls | Rows touched | Wall |
| --- | ---: | ---: | ---: |
| Search miss (`q` never matches) | **2** | 201 | **5 ms** |
| Code cap | **100** | 10,100 | — |

The 200-walk seed stops after 2 pages. A 10k-walk account still pays up to **100 sequential HTTP RPCs** per keystroke.

## Live unsigned

| URL | HTTP | TTFB |
| --- | ---: | ---: |
| `GET /?q=foo` (SPA HTML) | 200 | first **81 ms**, later 76–626 ms (median **93 ms**) |
| `GET /api/walkthroughs/home?q=test` | **307 /auth** | first **299 ms**, later 54–417 ms, median later **314 ms** (n=6) |
| static `/` | 200 | first **62 ms**, later median **77 ms** |

Do **not** close #840. Cheapest: `ilike` on `name`/`address` in one RPC, or `q` on `get_walkthrough_home_summary`.

Raw: `watch-436-search.json`, `watch-436-unsigned.json`
