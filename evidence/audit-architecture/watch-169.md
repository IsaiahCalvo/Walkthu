# Watch window 18 cycle 1 — query audit

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **82 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,153 ms**
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#818](https://github.com/IsaiahCalvo/Walkthu/issues/818): path-filter not landed
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-167 `15833f5a` **CANCELED** (`dpl_4RFLTZ1RTK2WGDoE2cWt3AxN8cFf`). Watch-168 `1d9e6f12` not listed yet. Last READY `956bcf95`. #763 stays open.

## Query audit (PGlite, same seed as watch-45/55/60/69/79/89/99/109/119/129/139/149/159)

`details.ts` still has **no** `.range()` / `.limit()` on nodes, media, or notes. `list.ts` still `MAX_SEARCH_SCAN_BATCHES = 100`. `max_rows = 1000`. `nodes_walkthrough_page_idx` exists.

| Query | Rows | Exec ms |
| --- | ---: | ---: |
| Home 51-walk + node counts | 51 | 4.93 |
| Home 51-walk + photo counts | 51 | 4.07 |
| Home extra rasters IN 50 | 50 | 0.37 |
| Home extra page_order IN 50 | 50 | 0.09 |
| Walk open nodes unbounded | **1,200** | **0.64** |
| Walk open media unbounded | **3,600** | **2.05** |
| Walk open notes unbounded | 1,200 | 0.73 |
| Walk open nodes one page | 24 | **0.038** |
| Nightly suite-fields 2nd nodes | 1,200 | 0.67 |
| nodes `limit 1000` | **1,000** | 0.97 (**200 dropped**) |
| Nodes list CSV cues cap 20k | 5,000 | 7.06 |
| Home search miss (200-walk seed) | 201 touched | **5 ms / 2 RPCs** (cap still **100**) |

Default Home is still **1 RPC**. Live unsigned `GET /api/walkthroughs/home?q=test` **307 /auth**: n=4 TTFB first **473 ms**, later **78–358 ms**, median **226 ms** vs static `/` **52 ms**.

Do **not** close #803 / #773 / #840. DB is fast; silent cap + search loop remain.

Raw: `watch-169-explain.json`
