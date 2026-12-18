# Watch window 42 cycle 1 — query audit

`origin/master` still **`7efa49e2`** (#1124 KAL-953 phone engine plan tools). Nightly latest listed READY of `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED** (`dpl_7RDRUmRDVqgzVBLwEmkvs5CLSFRM`, ignored-build-step). Live Pages still `app-CezY70Fr.js` (**744,584 B / 225,873 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB first **303 ms** / later 52–376 ms (median **53 ms**), no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; app **727 / 221 KiB**. Fast 3G first control last **5,706 ms** on `app-CezY70Fr.js` (watch-402)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-408 `792ec213` **CANCELED** (`dpl_34jTj3Ha2DGjpd5C4PQoQN5eygPs`). Current master leftover `7efa49e2` **CANCELED** (`dpl_8xWFNakGnEkGeSjGJJ3kNKHQeVby`). Last READY `956bcf95`. #763 stays open.

## Query audit (PGlite, same seed as watch-45/…/399)

`details.ts` still has **no** `.range()` / `.limit()` on nodes, media, or notes. `list.ts` still `MAX_SEARCH_SCAN_BATCHES = 100`. Debounce still **100 ms** (`home-tab-content.tsx:313`). `max_rows = 1000`. `nodes_walkthrough_page_idx` exists. Nightly `loadSuiteFields` is still a second unbounded nodes select.

| Query | Rows | Exec ms |
| --- | ---: | --- |
| Home 51-walk + node counts | 51 | 5.20 |
| Home 51-walk + photo counts | 51 | 3.77 |
| Home extra rasters IN 50 | 50 | 0.40 |
| Home extra page_order IN 50 | 50 | 0.09 |
| Walk open nodes unbounded | **1,200** | **0.65** |
| Walk open media unbounded | **3,600** | **2.28** |
| Walk open notes unbounded | 1,200 | 0.65 |
| Walk open nodes one page | 24 | **0.046** |
| Nightly suite-fields 2nd nodes | 1,200 | 0.59 |
| nodes `limit 1000` | **1,000** | 0.88 (**200 dropped**) |
| Nodes list CSV cues cap 20k | 5,000 | 6.71 |
| Home search miss (200-walk seed) | 201 touched | **5 ms / 2 RPCs** (cap still **100**) |

Default Home is still **1 RPC**. Live unsigned `GET /api/walkthroughs/home?q=test` **307 /auth**: n=6 TTFB first **78 ms**, later **54–373 ms**, median later **61 ms** vs static `/` median later **68 ms**.

Do **not** close #803 / #773 / #840. DB is fast; silent cap + search loop remain. Media exec **2.28 ms** vs watch-399 **2.38 ms** is jitter on the same unbounded scan.

Raw: `watch-409-explain.json`, `watch-409-unsigned.json`
