# Watch window 33 cycle 6 — Memory vs Plot #789 (t8; 60-min still running)

`origin/master` still **`e3d5943d`** (#1047 hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages still `app-BgyHRw60.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **262 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,208 ms** (watch-322)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed still watch-322 `4f3c54de` **CANCELED** (`dpl_5uLgHV6MHCGizV5joCEnwidBCERy`). Watch-323 `46ae7020` not listed yet. Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys. #763 stays open.

## Memory (production `/try`)

Device walks still ship `nodes: []`. Tiny 1-page PDF in the real viewer, then **100 replica pin buttons + 100 JPEG photos** (data-URL, `quality` 0.82). Pan / hover / replica popup / Record click for **8 min**. 60-minute idle sampler still running (`walkthu-heap-324`, harvest ~14:40 UTC).

Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`. Host `walkthru-ey6.pages.dev`.

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| `/try` PDF open | 1 | 6.22 MB | 739 | 639 | 12 | 49 |
| +100 pins +100 photos | 1 | 6.38 MB | 939 | 641 | 12 | 50 |
| PDF canvases ready | 1 | 7.72 MB | **958** | **811** | 12 | 51 |
| **t8** | 481 | 8.04 MB | **965** | **812** | 12 | 51 |
| idle 511 s | 511 | 8.05 MB | **959** | **811** | 12 | 51 |

Canvas-ready → t8 (**8.0 min**):

- DOM nodes **+7** (**0.875 / min**)
- Listeners **+1**
- Documents **+0**
- Network frozen at **51** / **0** fail
- Heap **+0.32 MB** (7.72 → 8.04; watch-314 was +0.34 MB 7.70 → 8.04; watch-304 +0.44 MB 7.99 → 8.43). Still Chrome GC jitter, not a leftover-DOM leak.

Pins stayed 100. Two canvases by t8. Record click showed `account-needed` (signed-out `/try`).

### Versus Plot #789

[Plot #789](https://github.com/IsaiahCalvo/Plot/issues/789) (closed; 30 min, 500 Devices / 60 Sheets):

| | Plot 30 min | Walkthru 8 min (`e3d5943d` live JS `app-BgyHRw60.js`) |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**) | 7.72 → 8.04 MB (**+0.32 MB**) |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 958 → 965 (**0.875 / min**) |
| Listeners | 1,095 → **21,925** | 811 → 812 |
| Documents | 2 → 8 | 12 → 12 |

Not Plot’s leftover-DOM leak. #767 stays the **mount** cost of live `useFloating` trees, not a session leak. Do **not** close. Do not file a new memory issue. 60-min harvest still running. Older heap sessions left alive.

Raw: `watch-324-t8.json`, `watch-324-memory.jsonl` (sampler still appending).
