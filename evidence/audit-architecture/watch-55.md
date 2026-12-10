# Watch window 6 cycle 11 — query audit rotation + leftover Vercel

`origin/master` still **`29e3048e`**. Nightly READY of that SHA (`dpl_4W8Qpp1yWLqnhb5GynAGr4zpHmg5`). `qa-evidence` Nightly **BLOCKED**. Live Pages `app-B0Zvs1pa.js`. No live sign-in. No product PR.

Nothing in #759–#891 to close this tick:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` still **4,626,775 B**
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): `/manifest.webmanifest` **473 B**, Function TTFB **432 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

The 04:20 timer fired during the 60-min heap wait. Watch-54 already harvested heap and covered #783 / #768. This tick rotates to the query audit.

## Query audit (PGlite, same seed as watch-45)

200 walks, 1,200 nodes / 3,600 photos on the heavy walk. `details.ts` still has **no** `.range()` / `.limit()` on nodes, media, or notes. `list.ts` still `MAX_SEARCH_SCAN_BATCHES = 100`. `supabase/config.toml` still `max_rows = 1000`.

| Query | Rows | Exec ms | Scan |
| --- | ---: | ---: | --- |
| Home 51-walk + node counts | 51 | 4.92 | Aggregate |
| Home 51-walk + photo counts | 51 | 4.13 | Aggregate |
| Home extra rasters IN 50 | 50 | 0.37 | Bitmap Heap |
| Home extra page_order IN 50 | 50 | 0.09 | Index |
| Walk open nodes unbounded | **1,200** | **0.66** | Index |
| Walk open media unbounded | **3,600** | **1.96** | Index |
| Walk open notes unbounded | 1,200 | 0.64 | Index |
| Walk open nodes one page | 24 | **0.034** | Index (`nodes_walkthrough_page_idx`) |
| Nightly suite-fields 2nd nodes | 1,200 | 0.58 | Index |
| nodes `limit 1000` | **1,000** | 0.84 | Limit (**200 dropped**) |
| Home search miss (200-walk seed) | 201 touched | **4 ms / 2 RPCs** | JS filter; cap still **100** |

Default Home is still **1 RPC**, not N+1. Search is still up to **100 sequential RPCs** with no SQL `q`. Live unsigned `GET /api/walkthroughs/home?q=test` **307 /auth**: first **281 ms**, warm **294 ms** vs static `/` **40–48 ms**.

Do **not** close #803 / #773 / #840. DB is fast; silent cap + search loop remain.

Raw: `watch-55-explain.json`.

## Leftover Vercel #763

`walkthrough` still CANCELED on every evidence push, including this window's watch-54 `f3260f05` (`dpl_8sGQXvzFSY6En6eNMm3vU3YyN1kw`). `vercel.json` on master still `"**": false`, `"master": true`. Nightly stays master-only READY. Do **not** close.
