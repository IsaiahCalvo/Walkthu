# Watch window 7 cycle 1 — query audit

`origin/master` moved **`29e3048e` → `d16d60b2`** (#1020, YAML only). Nightly READY of `d16d60b2` (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js` (**590,909 B**, the `29e3048e` web JS). `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to **close**:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **267 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#818](https://github.com/IsaiahCalvo/Walkthu/issues/818) / [#772](https://github.com/IsaiahCalvo/Walkthu/issues/772): **partial** — do not close
- [#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) filed; no new Whisper data

## #1020 on master (do not close #818 / #772)

YAML-only. Advisor `on.pull_request` removed (master push + `workflow_dispatch` only). Verify gained `concurrency` cancel-in-progress on PRs. **No** `paths:` filter. **No** mobile split.

Live Actions on this SHA:

| Workflow | Run | Result | Wall |
| --- | --- | --- | --- |
| verify | [48481974514](https://github.com/IsaiahCalvo/Walkthu/actions/runs/48481974514) | **success** | **524 s** (05:45:31–05:54:15) |
| supabase-advisor | [48481974403](https://github.com/IsaiahCalvo/Walkthu/actions/runs/48481974403) | **failure** | 33 s |

GitHub runners are live again (no longer 3–4 s empty). Path-filter and “web-only skips 53 mobile tests” are **not** done.

Leftover Vercel `walkthrough` CANCELED on this master SHA (`dpl_87pKu7EDDjSw2rfi9K3575BMZeuc`).

## Query audit (PGlite, same seed as watch-45/55)

`details.ts` still has **no** `.range()` / `.limit()` on nodes, media, or notes. `list.ts` still `MAX_SEARCH_SCAN_BATCHES = 100`. `max_rows = 1000`.

| Query | Rows | Exec ms |
| --- | ---: | ---: |
| Home 51-walk + node counts | 51 | 5.20 |
| Home 51-walk + photo counts | 51 | 3.89 |
| Home extra rasters IN 50 | 50 | 0.37 |
| Home extra page_order IN 50 | 50 | 0.10 |
| Walk open nodes unbounded | **1,200** | **0.65** |
| Walk open media unbounded | **3,600** | **1.84** |
| Walk open notes unbounded | 1,200 | 0.64 |
| Walk open nodes one page | 24 | **0.034** |
| Nightly suite-fields 2nd nodes | 1,200 | 0.61 |
| nodes `limit 1000` | **1,000** | 0.83 (**200 dropped**) |
| Home search miss (200-walk seed) | 201 touched | **4 ms / 2 RPCs** (cap still **100**) |

Default Home is still **1 RPC**. Live unsigned `GET /api/walkthroughs/home?q=test` **307 /auth**: first **267 ms**, warm **271 ms** vs static `/` **44 ms**.

Do **not** close #803 / #773 / #840. DB is fast; silent cap + search loop remain.

Raw: `watch-60-explain.json`
