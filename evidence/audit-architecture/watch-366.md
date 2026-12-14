# Watch window 37 cycle 8 — Home search 100 sequential RPCs (#840)

`origin/master` still **`e3d5943d`** (#1047 hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages still `app-BgyHRw60.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. #1047 / #1051 are not a fix for the search loop:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **304 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,160 ms** (watch-362)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-364`) last jsonl sample **2,013 s** (~33.6 min): heap **8.06 MB**, DOM **959**, listeners **811**, documents **12**, net **50**. Flat vs t8 idle. Harvest ~03:00 UTC.

Leftover `walkthrough` latest listed still watch-364 `a88bf5ce` **CANCELED** (`dpl_DWbyjqutvdp5HquzbLon3vcMQ2Qc`). Watch-365 `ba6e6fce` not listed yet. Last READY `956bcf95`. #763 stays open.

## Search loop (`list.ts` on `origin/master` `e3d5943d`)

Still `MAX_SEARCH_SCAN_BATCHES = 100`. Filtered Home still calls `get_walkthrough_home_summary` sequentially with **no SQL `q`**. JS filter on `name` / `address`. Status-filter branch remains even though Home tabs are gone. Default unfiltered Home is **1 RPC**. PDF raster thumbs / `page_order` extras are still on the page; they do **not** add `q` to the RPC. Client debounce still **100 ms**.

PGlite 200-walk seed:

| | Calls | Rows touched | Wall |
| --- | ---: | ---: | ---: |
| Search miss (`q` never matches) | **2** | 201 | **6 ms** |
| Code cap | **100** | 10,100 | — |

The 200-walk seed stops after 2 pages. A 10k-walk account still pays up to **100 sequential HTTP RPCs** per keystroke.

## Live unsigned

| URL | HTTP | TTFB |
| --- | ---: | ---: |
| `GET /?q=foo` (SPA HTML) | 200 | first **77 ms**, later 64–76 ms (median **67 ms**) |
| `GET /api/walkthroughs/home?q=test` | **307 /auth** | first **56 ms**, later 44–337 ms, median later **53 ms** (n=6) |
| static `/` | 200 | first **59 ms**, later 52–68 ms (median **64 ms**) |

Do **not** close #840. Cheapest: `ilike` on `name`/`address` in one RPC, or `q` on `get_walkthrough_home_summary`.

Raw: `watch-366-search.json`, `watch-366-unsigned.json`
