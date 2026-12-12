# Watch window 27 cycle 1 — query audit

`origin/master` **moved** `ddd6300d` → **`7ac3826c`** (#1041 privacy page names Cloudflare hosting and Brevo email). Live Pages now `app-BPsm6d87.js` (**589,999 B raw / 175,464 B gzip9**). Home still modulepreloads editor + pdfjs. Nightly latest listed READY is still `ddd6300d` (`dpl_4VEq18T1B67Dh7ZenJB1HU8xWAbG`); `7ac3826c` not listed yet. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. #1041 is copy on the privacy page, not a table fix:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **315 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,175 ms** on `app-B0Zvs1pa.js` (watch-252)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#818](https://github.com/IsaiahCalvo/Walkthu/issues/818): path-filter not landed
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-254 `1b204e24` **CANCELED** (`dpl_CrmmD7pUbB3Gpk3ZnYECXCXn6MzH`). Watch-258 `b399c394` not listed yet. Last READY `956bcf95`. #763 stays open.

## Query audit (PGlite, same seed as watch-45/…/249)

`details.ts` still has **no** `.range()` / `.limit()` on nodes, media, or notes. `list.ts` still `MAX_SEARCH_SCAN_BATCHES = 100`. `max_rows = 1000`. `nodes_walkthrough_page_idx` exists.

| Query | Rows | Exec ms |
| --- | ---: | ---: |
| Home 51-walk + node counts | 51 | 5.65 |
| Home 51-walk + photo counts | 51 | 3.82 |
| Home extra rasters IN 50 | 50 | 0.36 |
| Home extra page_order IN 50 | 50 | 0.09 |
| Walk open nodes unbounded | **1,200** | **0.64** |
| Walk open media unbounded | **3,600** | **2.09** |
| Walk open notes unbounded | 1,200 | 0.71 |
| Walk open nodes one page | 24 | **0.035** |
| Nightly suite-fields 2nd nodes | 1,200 | 0.65 |
| nodes `limit 1000` | **1,000** | 0.96 (**200 dropped**) |
| Nodes list CSV cues cap 20k | 5,000 | 7.34 |
| Home search miss (200-walk seed) | 201 touched | **4 ms / 2 RPCs** (cap still **100**) |

Default Home is still **1 RPC**. Live unsigned `GET /api/walkthroughs/home?q=test` **307 /auth**: n=4 TTFB first **299 ms**, later **287–445 ms**, median **294 ms** vs static `/` median **41 ms**.

Do **not** close #803 / #773 / #840. DB is fast; silent cap + search loop remain.

Raw: `watch-259-explain.json`
