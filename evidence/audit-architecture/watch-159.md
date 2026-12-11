# Watch window 17 cycle 1 — query audit

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **591 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,145 ms**
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#818](https://github.com/IsaiahCalvo/Walkthu/issues/818): path-filter not landed
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-154 `8cedbf00` **CANCELED** (`dpl_8zCVH9MXeYaKDH9w45K6Vt4GPPJw`). Watch-155–158 evidence SHAs not listed yet. Last READY `956bcf95`. #763 stays open.

## Query audit (PGlite, same seed as watch-45/55/60/69/79/89/99/109/119/129/139/149)

`details.ts` still has **no** `.range()` / `.limit()` on nodes, media, or notes. `list.ts` still `MAX_SEARCH_SCAN_BATCHES = 100`. `max_rows = 1000`. `nodes_walkthrough_page_idx` exists.

| Query | Rows | Exec ms |
| --- | ---: | ---: |
| Home 51-walk + node counts | 51 | 5.42 |
| Home 51-walk + photo counts | 51 | 3.98 |
| Home extra rasters IN 50 | 50 | 0.42 |
| Home extra page_order IN 50 | 50 | 0.09 |
| Walk open nodes unbounded | **1,200** | **1.98** |
| Walk open media unbounded | **3,600** | **1.87** |
| Walk open notes unbounded | 1,200 | 0.65 |
| Walk open nodes one page | 24 | **0.035** |
| Nightly suite-fields 2nd nodes | 1,200 | 0.60 |
| nodes `limit 1000` | **1,000** | 0.86 (**200 dropped**) |
| Nodes list CSV cues cap 20k | 5,000 | 7.13 |
| Home search miss (200-walk seed) | 201 touched | **6 ms / 2 RPCs** (cap still **100**) |

Default Home is still **1 RPC**. Live unsigned `GET /api/walkthroughs/home?q=test` **307 /auth**: n=4 TTFB first **288 ms**, later **44–272 ms**, median **164 ms** vs static `/` **44 ms**.

Do **not** close #803 / #773 / #840. DB is fast; silent cap + search loop remain.

Raw: `watch-159-explain.json`
