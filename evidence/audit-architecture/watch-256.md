# Watch window 26 cycle 8 — Home search 100 sequential RPCs (#840)

`origin/master` **moved** `d16d60b2` → **`611fe5b0`** (#1039 KAL-923: remove All / Draft / Ready tabs from Home). Nightly READY of the new SHA (`dpl_DPWEFonYKcFeTkZRBrN9LLziGmuM`). Live Pages now `app-BvuSBtDw.js` (**589,797 B raw / 175,382 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. #1039 is not a fix for the table:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **402 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last measured **5,175 ms** on the previous `app-B0Zvs1pa.js` (watch-252)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY; new SHA READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-254`) last jsonl sample **2,397 s** (~40.0 min): heap **9.41 MB**, DOM **958**, listeners **811**, documents **12**, net **51**. Flat vs t8 idle. t8→this peek heap **+8,960 B**, DOM **−6**. Node process still running. Harvest ~17:40 UTC.

Leftover `walkthrough` latest listed watch-254 `1b204e24` **CANCELED** (`dpl_CrmmD7pUbB3Gpk3ZnYECXCXn6MzH`); watch-255 `29557133` not listed yet. Leftover SHA `611fe5b0` not listed. Last READY `956bcf95`. #763 stays open.

## Search loop (`list.ts` on `origin/master` `611fe5b0`)

Still `MAX_SEARCH_SCAN_BATCHES = 100`. Filtered Home still calls `get_walkthrough_home_summary` sequentially with **no SQL `q`**. JS filter on `name` / `address`. Status-filter branch remains in `list.ts` even though Home tabs are gone. Default unfiltered Home is **1 RPC**.

PGlite 200-walk seed:

| | Calls | Rows touched | Wall |
| --- | ---: | ---: | ---: |
| Search miss (`q` never matches) | **2** | 201 | **5 ms** |
| Code cap | **100** | 10,100 | — |

The 200-walk seed stops after 2 pages. A 10k-walk account still pays up to **100 sequential HTTP RPCs** per keystroke.

## Live unsigned

| URL | HTTP | TTFB |
| --- | ---: | ---: |
| `GET /?q=foo` (SPA HTML) | 200 | first **79 ms**, later 32–65 ms (median **48 ms**) |
| `GET /api/walkthroughs/home?q=test` | **307 /auth** | first **58 ms**, later 34–281 ms, median **56 ms** |
| static `/` | 200 | first **45 ms**, median **43 ms** |

Do **not** close #840. Cheapest: `ilike` on `name`/`address` in one RPC, or `q` on `get_walkthrough_home_summary`.

Raw: `watch-256-search.json`
