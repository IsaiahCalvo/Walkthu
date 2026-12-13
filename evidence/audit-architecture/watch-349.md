# Watch window 36 cycle 1 — query audit

`origin/master` still **`e3d5943d`** (#1047 hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages still `app-BgyHRw60.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **292 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,243 ms** on `app-BgyHRw60.js` (watch-342)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed still watch-344 `0e3b648a` **CANCELED** (`dpl_59nkzMw3sxz7EjuFSQVjCo2cx3XU`, ignored-build-step). Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys. Watch-345–348 not listed yet. #763 stays open.

## Query audit (PGlite, same seed as watch-45/…/339)

`details.ts` still has **no** `.range()` / `.limit()` on nodes, media, or notes. `list.ts` still `MAX_SEARCH_SCAN_BATCHES = 100`. `max_rows = 1000`. `nodes_walkthrough_page_idx` exists. Nightly `loadSuiteFields` is still a second unbounded nodes select.

| Query | Rows | Exec ms |
| --- | ---: | ---: |
| Home 51-walk + node counts | 51 | 5.06 |
| Home 51-walk + photo counts | 51 | 3.81 |
| Home extra rasters IN 50 | 50 | 0.42 |
| Home extra page_order IN 50 | 50 | 0.09 |
| Walk open nodes unbounded | **1,200** | **0.68** |
| Walk open media unbounded | **3,600** | **2.29** |
| Walk open notes unbounded | 1,200 | 1.01 |
| Walk open nodes one page | 24 | **0.045** |
| Nightly suite-fields 2nd nodes | 1,200 | 0.86 |
| nodes `limit 1000` | **1,000** | 1.30 (**200 dropped**) |
| Nodes list CSV cues cap 20k | 5,000 | 9.81 |
| Home search miss (200-walk seed) | 201 touched | **10 ms / 2 RPCs** (cap still **100**) |

Default Home is still **1 RPC**. Live unsigned `GET /api/walkthroughs/home?q=test` **307 /auth**: n=6 TTFB first **346 ms**, later **47–328 ms**, median later **269 ms** vs static `/` median later **62 ms**.

Do **not** close #803 / #773 / #840. DB is fast; silent cap + search loop remain. Media exec **2.29 ms** vs watch-339 **1.92 ms** / watch-329 **2.53 ms** is jitter on the same unbounded scan.

Raw: `watch-349-explain.json`, `watch-349-unsigned.json`
