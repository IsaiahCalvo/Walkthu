# Watch window 28 cycle 8 — Home search 100 sequential RPCs (#840)

`origin/master` **moved** `f930af27` → **`e3d5943d`** via `b4180af8` (#1051 Projects/Templates Survey sizes) and `e3d5943d` (#1047 hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages now `app-BgyHRw60.js` (**601,077 B raw / 178,867 B gzip9**; was `app-tod6Q-1O.js` 597,154 / 177,961). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. #1047 / #1051 are not a fix for the search loop:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **234 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,266 ms** on previous `app-tod6Q-1O.js` (watch-272)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY; new SHA READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-274`) last jsonl sample **2,103 s** (~35.1 min): heap **9.43 MB**, DOM **959**, listeners **811**, documents **12**, net **51**. Flat vs t8 idle. t8→this peek heap **+8,940 B**, DOM **−6**. Node process still running. Harvest ~23:40 UTC.

Leftover `walkthrough` latest listed watch-274 `704c8f79` **CANCELED** (`dpl_2aeV9mjruKrsr9uGdmpAFZwQdfmX`); watch-275 `4d1d8287` not listed yet. Last READY `956bcf95`. #763 stays open.

## Search loop (`list.ts` on `origin/master` `e3d5943d`)

Still `MAX_SEARCH_SCAN_BATCHES = 100`. Filtered Home still calls `get_walkthrough_home_summary` sequentially with **no SQL `q`**. JS filter on `name` / `address`. Status-filter branch remains even though Home tabs are gone. Default unfiltered Home is **1 RPC**. `loadHomeExtras` (created_at / project / size) is still on the page; it does **not** add `q` to the RPC.

PGlite 200-walk seed:

| | Calls | Rows touched | Wall |
| --- | ---: | ---: | ---: |
| Search miss (`q` never matches) | **2** | 201 | **5 ms** |
| Code cap | **100** | 10,100 | — |

The 200-walk seed stops after 2 pages. A 10k-walk account still pays up to **100 sequential HTTP RPCs** per keystroke.

## Live unsigned

| URL | HTTP | TTFB |
| --- | ---: | ---: |
| `GET /?q=foo` (SPA HTML) | 200 | first **66 ms**, later 53–73 ms (median **65.5 ms**) |
| `GET /api/walkthroughs/home?q=test` | **307 /auth** | first **292 ms**, later 54–397 ms, median **300 ms** |
| static `/` | 200 | first **63 ms**, median **59 ms** |

Do **not** close #840. Cheapest: `ilike` on `name`/`address` in one RPC, or `q` on `get_walkthrough_home_summary`.

Raw: `watch-276-search.json`
