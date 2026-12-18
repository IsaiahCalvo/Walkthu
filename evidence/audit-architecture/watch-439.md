# Watch window 45 cycle 1 — query audit

`origin/master` still **`e3b9e553`** (#1129 KAL-953 Fit page). Nightly latest listed READY of `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED** (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`, ignored-build-step). Live Pages still `app-CWmCmblv.js` (**744,866 B / 226,042 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. Fast 3G first control last **5,685 ms** on `app-CvGg6GTN.js` (watch-432). `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB first **49 ms** / later 44–285 ms (median **257 ms**), no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; app **727 / 221 KiB**. Fast 3G first control last **5,685 ms** on `app-CvGg6GTN.js` (watch-432); live JS still `app-CWmCmblv.js`
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-438 `d26b6a89` **CANCELED** (`dpl_HHVvpW2UdKBVbZPVudnF3hyQ2mVe`). Current master leftover `e3b9e553` **CANCELED** (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`). Last READY `956bcf95`. #763 stays open.

## Query audit (PGlite, same seed as watch-45/…/429)

`details.ts` still has **no** `.range()` / `.limit()` on nodes, media, or notes (the `.range()` at line 109 is floor-asset paging). `list.ts` still `MAX_SEARCH_SCAN_BATCHES = 100`. Debounce still **100 ms** (`home-tab-content.tsx:364` on `origin/master`). `max_rows = 1000`. `nodes_walkthrough_page_idx` exists. Nightly `loadSuiteFields` is still a second unbounded nodes select.

| Query | Rows | Exec ms |
| --- | ---: | --- |
| Home 51-walk + node counts | 51 | 5.23 |
| Home 51-walk + photo counts | 51 | 4.15 |
| Home extra rasters IN 50 | 50 | 0.45 |
| Home extra page_order IN 50 | 50 | 0.09 |
| Walk open nodes unbounded | **1,200** | **0.68** |
| Walk open media unbounded | **3,600** | **2.16** |
| Walk open notes unbounded | 1,200 | 0.97 |
| Walk open nodes one page | 24 | **0.046** |
| Nightly suite-fields 2nd nodes | 1,200 | 0.68 |
| nodes `limit 1000` | **1,000** | 1.11 (**200 dropped**) |
| Nodes list CSV cues cap 20k | 5,000 | 8.78 |
| Home search miss (200-walk seed) | 201 touched | **4 ms / 2 RPCs** (cap still **100**) |

Default Home is still **1 RPC**. Live unsigned `GET /api/walkthroughs/home?q=test` **307 /auth**: n=6 TTFB first **238 ms**, later **36–252 ms**, median later **54 ms** vs static `/` median later **64 ms**.

Do **not** close #803 / #773 / #840. DB is fast; silent cap + search loop remain. Media exec **2.16 ms** vs watch-429 **2.45 ms** is jitter on the same unbounded scan.

Raw: `watch-439-explain.json`, `watch-439-unsigned.json`
