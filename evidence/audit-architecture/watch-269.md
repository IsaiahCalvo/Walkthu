# Watch window 28 cycle 1 — query audit

`origin/master` still **`f930af27`** (#1038 controls match Survey). Nightly READY of that SHA (`dpl_8jqjNfTmb2KqxNm6fvMw3shN4kgo`). Live Pages still `app-tod6Q-1O.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **286 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,176 ms** on `app-DR9LaSYY.js` (watch-262)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#818](https://github.com/IsaiahCalvo/Walkthu/issues/818): path-filter not landed
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY; `f930af27` READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-266 `09221e23` **CANCELED** (`dpl_8Fv4R5yGy8KaazbLzob5v9CaGrtX`). Watch-267 `f816734d` and watch-268 `930fbb2f` not listed yet. Last READY `956bcf95`. #763 stays open.

## Query audit (PGlite, same seed as watch-45/…/259)

`details.ts` still has **no** `.range()` / `.limit()` on nodes, media, or notes. `list.ts` still `MAX_SEARCH_SCAN_BATCHES = 100`. `max_rows = 1000`. `nodes_walkthrough_page_idx` exists.

| Query | Rows | Exec ms |
| --- | ---: | ---: |
| Home 51-walk + node counts | 51 | 6.52 |
| Home 51-walk + photo counts | 51 | 4.05 |
| Home extra rasters IN 50 | 50 | 0.38 |
| Home extra page_order IN 50 | 50 | 0.09 |
| Walk open nodes unbounded | **1,200** | **0.71** |
| Walk open media unbounded | **3,600** | **1.95** |
| Walk open notes unbounded | 1,200 | 0.69 |
| Walk open nodes one page | 24 | **0.039** |
| Nightly suite-fields 2nd nodes | 1,200 | 0.67 |
| nodes `limit 1000` | **1,000** | 0.97 (**200 dropped**) |
| Nodes list CSV cues cap 20k | 5,000 | 10.89 |
| Home search miss (200-walk seed) | 201 touched | **7 ms / 2 RPCs** (cap still **100**) |

Default Home is still **1 RPC**. Live unsigned `GET /api/walkthroughs/home?q=test` **307 /auth**: n=4 TTFB first **295 ms**, later **337–491 ms**, median **382 ms** vs static `/` median **60 ms**.

Do **not** close #803 / #773 / #840. DB is fast; silent cap + search loop remain.

Raw: `watch-269-explain.json`
