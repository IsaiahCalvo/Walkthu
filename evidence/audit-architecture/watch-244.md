# Watch window 25 cycle 6 — Memory vs Plot #789 (t8; 60-min still running)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **256 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,119 ms** (watch-242)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-243 `91993456` **CANCELED** (`dpl_2Nzbzd73U8yCDy4PCn7oBwAUQBep`). Last READY `956bcf95`. #763 stays open.

## Memory (production `/try`)

Device walks still ship `nodes: []`. Tiny 1-page PDF in the real viewer, then **100 replica pin buttons + 100 JPEG photos** (data-URL, `quality` 0.82). Pan / hover / replica popup / Record click for **8 min**. 60-minute idle sampler still running (`walkthu-heap-244`, harvest ~14:40 UTC).

Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`. Host `walkthru-ey6.pages.dev`.

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| `/try` PDF open | 1 | 6.56 MB | 738 | 639 | 12 | 49 |
| +100 pins +100 photos | 1 | 6.71 MB | 938 | 641 | 12 | 50 |
| PDF canvases ready | 1 | 8.33 MB | **958** | **811** | 12 | 51 |
| **t8** | 482 | 9.40 MB | **964** | **812** | 12 | 51 |
| idle 512 s | 512 | 9.41 MB | **958** | **811** | 12 | 51 |

Canvas-ready → t8 (**8.0 min**):

- DOM nodes **+6** (**0.75 / min**)
- Listeners **+1**
- Documents **+0**
- Network frozen at **51** / **0** fail
- Heap **+1.07 MB** (8.33 → 9.40; watch-234 was +0.34 MB to 8.42 MB; watch-224 was +0.36 MB to 8.38 MB; watch-214 was +0.21 MB to 8.03 MB). Still Chrome GC jitter, not a leftover-DOM leak.

Record click set `account-needed` (expected, no account). Pins stayed 100.

### Versus Plot #789

[Plot #789](https://github.com/IsaiahCalvo/Plot/issues/789) (closed; 30 min, 500 Devices / 60 Sheets):

| | Plot 30 min | Walkthru 8 min (`d16d60b2` live JS `29e3048e`) |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**) | 8.33 → 9.40 MB (**+1.07 MB**) |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 958 → 964 (**0.75 / min**) |
| Listeners | 1,095 → **21,925** | 811 → 812 |
| Documents | 2 → 8 | 12 → 12 |

Not Plot’s leftover-DOM leak. #767 stays the **mount** cost of live `useFloating` trees, not a session leak. Do **not** close. Do not file a new memory issue. 60-min harvest still running. Older heap sessions left alive.

Raw: `watch-244-t8.json`, `watch-244-memory.jsonl` (sampler still appending).
