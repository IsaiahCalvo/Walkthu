# Watch window 8 cycle 1 — query audit

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **377 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#818](https://github.com/IsaiahCalvo/Walkthu/issues/818): path-filter not landed

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

## Query audit (PGlite, same seed as watch-45/55/60)

`details.ts` still has **no** `.range()` / `.limit()` on nodes, media, or notes. `list.ts` still `MAX_SEARCH_SCAN_BATCHES = 100`. `max_rows = 1000`.

| Query | Rows | Exec ms |
| --- | ---: | ---: |
| Home 51-walk + node counts | 51 | 4.90 |
| Home 51-walk + photo counts | 51 | 3.76 |
| Home extra rasters IN 50 | 50 | 0.40 |
| Home extra page_order IN 50 | 50 | 0.09 |
| Walk open nodes unbounded | **1,200** | **0.66** |
| Walk open media unbounded | **3,600** | **2.50** |
| Walk open notes unbounded | 1,200 | 0.89 |
| Walk open nodes one page | 24 | **0.044** |
| Nightly suite-fields 2nd nodes | 1,200 | 0.84 |
| nodes `limit 1000` | **1,000** | 1.19 (**200 dropped**) |
| Home search miss (200-walk seed) | 201 touched | **4 ms / 2 RPCs** (cap still **100**) |

Default Home is still **1 RPC**. Live unsigned `GET /api/walkthroughs/home?q=test` **307 /auth**: n=4 TTFB **275–407 ms**, median **278 ms** vs static `/` **64 ms**.

Do **not** close #803 / #773 / #840. DB is fast; silent cap + search loop remain.

Leftover `walkthrough` still CANCELED on tester `9a006e60` (`dpl_EqbBvPKor94YP4d7xtkzc6LdAHAa`).

Raw: `watch-69-explain.json`
