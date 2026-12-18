# Watch window 41 cycle 8 — Home search 100 sequential RPCs (#840)

`origin/master` still **`7efa49e2`** (#1124 KAL-953 phone engine plan tools). Nightly latest listed READY of `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED**. Live Pages still `app-CezY70Fr.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **494 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,706 ms** on `app-CezY70Fr.js` (watch-402)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-404`) last jsonl sample **2,383 s** (~39.7 min): heap **8.95 MB**, DOM **977**, listeners **853**, documents **12**, net **64**. Frozen vs idle-1112s (same **8,953,736 B**). t8→this peek heap **+9,140 B**, DOM **−6**. Harvest ~14:20 UTC.

Leftover `walkthrough` latest listed watch-405 `9223e374` **CANCELED** (`dpl_BVLZwPa3gvDmPNoVuiaPobQhwHay`, ignored-build-step). Last READY `956bcf95`. #763 stays open.

## Search loop (`list.ts` on `origin/master` `7efa49e2`)

Still `MAX_SEARCH_SCAN_BATCHES = 100`. Filtered Home still calls `get_walkthrough_home_summary` sequentially with **no SQL `q`**. JS filter on `name` / `address`. Status-filter branch remains even though Home tabs are gone. Default unfiltered Home is **1 RPC**. PDF raster thumbs / `page_order` extras are still on the page; they do **not** add `q` to the RPC. Client debounce still **100 ms** (`home-tab-content.tsx:313`).

PGlite 200-walk seed:

| | Calls | Rows touched | Wall |
| --- | ---: | ---: | ---: |
| Search miss (`q` never matches) | **2** | 201 | **5 ms** |
| Code cap | **100** | 10,100 | — |

The 200-walk seed stops after 2 pages. A 10k-walk account still pays up to **100 sequential HTTP RPCs** per keystroke.

## Live unsigned

| URL | HTTP | TTFB |
| --- | ---: | ---: |
| `GET /?q=foo` (SPA HTML) | 200 | first **85 ms**, later 74–105 ms (median **84 ms**) |
| `GET /api/walkthroughs/home?q=test` | **307 /auth** | first **355 ms**, later 71–569 ms, median later **388 ms** (n=6) |
| static `/` | 200 | first **87 ms**, later median **86 ms** (uncontended rerun; parallel-seed first hit was 23 s and discarded) |

Do **not** close #840. Cheapest: `ilike` on `name`/`address` in one RPC, or `q` on `get_walkthrough_home_summary`.

Raw: `watch-406-search.json`, `watch-406-unsigned.json`
