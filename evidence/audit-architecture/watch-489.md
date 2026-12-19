# Watch window 50 cycle 1 — query audit

`origin/master` still **`e3b9e553`** (#1129 KAL-953 Fit page). Nightly latest listed READY of `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED** (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`, ignored-build-step). Live Pages still `app-CWmCmblv.js` (**744,866 B / 226,042 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. Fast 3G first control last **5,688 ms** on `app-CWmCmblv.js` (watch-482). `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; app **727 / 221 KiB**. Fast 3G first control last **5,688 ms** on `app-CWmCmblv.js` (watch-482)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-488 `fbd580cd` **CANCELED** (`dpl_6pRw7HzrPzyPVq2v5QimUAVo4TJf`). Watch-485 `c036be0b` / 486 `78376cac` / 487 `3e49eb0f` leftover never listed. Current master leftover `e3b9e553` **CANCELED** (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`). Last READY `956bcf95`. `vercel.json` still `master: true`. #763 stays open.

## Query audit (PGlite, same seed as watch-45/…/479)

`details.ts` still has **no** `.range()` / `.limit()` on nodes, media, or notes. `list.ts` still `MAX_SEARCH_SCAN_BATCHES = 100`. Debounce still **100 ms** (`upload/home-tab-content.tsx:364` on `origin/master`). `max_rows = 1000`. `nodes_walkthrough_page_idx` exists. Nightly `loadSuiteFields` is still a second unbounded nodes select.

| Query | Rows | Exec ms |
| --- | ---: | --- |
| Home 51-walk + node counts | 51 | 6.14 |
| Home 51-walk + photo counts | 51 | 3.97 |
| Home extra rasters IN 50 | 50 | 0.39 |
| Home extra page_order IN 50 | 50 | 0.09 |
| Walk open nodes unbounded | **1,200** | **0.69** |
| Walk open media unbounded | **3,600** | **2.06** |
| Walk open notes unbounded | 1,200 | 0.73 |
| Walk open nodes one page | 24 | **0.039** |
| Nightly suite-fields 2nd nodes | 1,200 | 0.69 |
| nodes `limit 1000` | **1,000** | 1.03 (**200 dropped**) |
| Nodes list CSV cues cap 20k | 5,000 | 7.41 |
| Home search miss (200-walk seed) | 201 touched | **5 ms / 2 RPCs** (cap still **100**) |

Default Home is still **1 RPC**. Live unsigned `GET /api/walkthroughs/home?q=test` **307 /auth**: n=6 TTFB first **285 ms**, later **104–491 ms**, median later **388 ms** vs static `/` median later **59 ms**.

Do **not** close #803 / #773 / #840. DB is fast; silent cap + search loop remain. Media exec **2.06 ms** vs watch-479 **2.01 ms** is jitter on the same unbounded scan.

Raw: `watch-489-explain.json`, `watch-489-unsigned.json`
