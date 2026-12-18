# Watch window 43 cycle 8 — Home search 100 sequential RPCs (#840)

`origin/master` still **`70b23b53`** (#1128 KAL-957 sign-in stall). Nightly latest listed READY of `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED**. Live Pages still `app-CvGg6GTN.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,676 ms** on `app-BxAHGJD4.js` (watch-422); live JS still `app-CvGg6GTN.js`
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-424`) last jsonl sample **2,365 s** (~39.4 min): heap **8.47 MB**, DOM **978**, listeners **853**, documents **12**, net **64**. Frozen vs idle-511s (same **8,472,188 B**). t8→this peek heap **+9,208 B**, DOM **−6**. Harvest ~20:21 UTC.

Leftover `walkthrough` latest listed watch-425 `0a2b214e` **CANCELED** (`dpl_PgXjrTHeZ2Sq6tkbEWRQaBqKAAKp`, ignored-build-step). Last READY `956bcf95`. #763 stays open.

## Search loop (`list.ts` on `origin/master` `70b23b53`)

Still `MAX_SEARCH_SCAN_BATCHES = 100`. Filtered Home still calls `get_walkthrough_home_summary` sequentially with **no SQL `q`**. JS filter on `name` / `address`. Status-filter branch remains even though Home tabs are gone. Default unfiltered Home is **1 RPC**. PDF raster thumbs / `page_order` extras are still on the page; they do **not** add `q` to the RPC. Client debounce still **100 ms** (`home-tab-content.tsx:313`).

PGlite 200-walk seed:

| | Calls | Rows touched | Wall |
| --- | ---: | ---: | ---: |
| Search miss (`q` never matches) | **2** | 201 | **4 ms** |
| Code cap | **100** | 10,100 | — |

The 200-walk seed stops after 2 pages. A 10k-walk account still pays up to **100 sequential HTTP RPCs** per keystroke.

## Live unsigned

| URL | HTTP | TTFB |
| --- | ---: | ---: |
| `GET /?q=foo` (SPA HTML) | 200 | first **83 ms**, later 60–133 ms (median **82 ms**) |
| `GET /api/walkthroughs/home?q=test` | **307 /auth** | first **370 ms**, later 58–392 ms, median later **369 ms** (n=6) |
| static `/` | 200 | first **84 ms**, later median **101 ms** (uncontended) |

Do **not** close #840. Cheapest: `ilike` on `name`/`address` in one RPC, or `q` on `get_walkthrough_home_summary`.

Raw: `watch-426-search.json`, `watch-426-unsigned.json`
