# Watch window 44 cycle 1 — query audit

`origin/master` still **`70b23b53`** (#1128 KAL-957 sign-in stall). Nightly latest listed READY of `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED** (`dpl_5F14thJDCVepJMQZvEUb7ujP7be4`, ignored-build-step). Live Pages still `app-CvGg6GTN.js` (**744,866 B / 226,050 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB first **41 ms** / later 52–303 ms (median **56 ms**), no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; app **727 / 221 KiB**. Fast 3G first control last **5,676 ms** on `app-BxAHGJD4.js` (watch-422); live JS still `app-CvGg6GTN.js`
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-428 `b826f2b7` **CANCELED** (`dpl_J3XwrZQyH1Dp1478aXMwsuMoR2j7`). Current master leftover `70b23b53` **CANCELED** (`dpl_6UkrxjFRm2WqhW3Wb7SPBdwBCfJu`). Last READY `956bcf95`. #763 stays open.

## Query audit (PGlite, same seed as watch-45/…/419)

`details.ts` still has **no** `.range()` / `.limit()` on nodes, media, or notes. `list.ts` still `MAX_SEARCH_SCAN_BATCHES = 100`. Debounce still **100 ms** (`home-tab-content.tsx:313`). `max_rows = 1000`. `nodes_walkthrough_page_idx` exists. Nightly `loadSuiteFields` is still a second unbounded nodes select.

| Query | Rows | Exec ms |
| --- | ---: | --- |
| Home 51-walk + node counts | 51 | 4.80 |
| Home 51-walk + photo counts | 51 | 3.78 |
| Home extra rasters IN 50 | 50 | 0.39 |
| Home extra page_order IN 50 | 50 | 0.09 |
| Walk open nodes unbounded | **1,200** | **0.66** |
| Walk open media unbounded | **3,600** | **2.45** |
| Walk open notes unbounded | 1,200 | 0.79 |
| Walk open nodes one page | 24 | **0.042** |
| Nightly suite-fields 2nd nodes | 1,200 | 0.74 |
| nodes `limit 1000` | **1,000** | 1.08 (**200 dropped**) |
| Nodes list CSV cues cap 20k | 5,000 | 8.30 |
| Home search miss (200-walk seed) | 201 touched | **4 ms / 2 RPCs** (cap still **100**) |

Default Home is still **1 RPC**. Live unsigned `GET /api/walkthroughs/home?q=test` **307 /auth**: n=6 TTFB first **338 ms**, later **55–474 ms**, median later **73 ms** vs static `/` median later **71 ms**.

Do **not** close #803 / #773 / #840. DB is fast; silent cap + search loop remain. Media exec **2.45 ms** vs watch-419 **1.86 ms** is jitter on the same unbounded scan.

Raw: `watch-429-explain.json`, `watch-429-unsigned.json`
