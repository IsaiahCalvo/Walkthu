# Watch window 18 cycle 8 — Home search 100 sequential RPCs (#840)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **341 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,449 ms**
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-174`) at **2,073 s** (~35 min): heap **8.43 MB**, DOM **958**, listeners **811**, documents **12**, net **51**. Flat vs t8 idle. t8→this peek heap **+8,960 B**, DOM **−6**. Harvest ~17:40 UTC.

Leftover `walkthrough` latest listed watch-174 `57d9d4e1` **CANCELED** (`dpl_7TXaZPkvEePRdCN2451TpvfrBy4X`); watch-175 `aabb46f3` not listed yet. Last READY `956bcf95`. #763 stays open.

## Search loop (`list.ts` on `origin/master`)

Still `MAX_SEARCH_SCAN_BATCHES = 100`. Filtered Home still calls `get_walkthrough_home_summary` sequentially with **no SQL `q`**. JS filter on `name` / `address`. Default unfiltered Home is **1 RPC**. Client debounce **100 ms**. Server search only runs when `hasNextPage` (first page is local).

PGlite 200-walk seed:

| | Calls | Rows touched | Wall |
| --- | ---: | ---: | ---: |
| Search miss (`q` never matches) | **2** | 201 | **4 ms** |
| Code cap | **100** | 10,100 | — |

The 200-walk seed stops after 2 pages. A 10k-walk account still pays up to **100 sequential HTTP RPCs** per keystroke.

## Live unsigned

| URL | HTTP | TTFB |
| --- | ---: | ---: |
| `GET /?q=foo` (SPA HTML) | 200 | **43–74 ms** (median **63 ms**) |
| `GET /api/walkthroughs/home?q=test` | **307 /auth** | first **368 ms**, later **62–350 ms** (median **338 ms**) |
| static `/` | 200 | median **51 ms** |

Do **not** close #840. Cheapest: `ilike` on `name`/`address` in one RPC, or `q` on `get_walkthrough_home_summary`.

Raw: `watch-176-search.json`
