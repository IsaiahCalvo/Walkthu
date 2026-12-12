# Watch window 27 cycle 6 — Memory vs Plot #789 (t8; 60-min still running)

`origin/master` still **`9aef86ac`** (#1042 auth-link hash). Nightly latest listed READY still `ddd6300d` (`dpl_4VEq18T1B67Dh7ZenJB1HU8xWAbG`). Live Pages still `app-DR9LaSYY.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **625 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,176 ms** (watch-262)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-263 `1543b502` **CANCELED** (`dpl_8DPi25wVeVbDfZSEKZKEkUgf9vQ9`). Last READY `956bcf95`. #763 stays open.

## Memory (production `/try`)

Device walks still ship `nodes: []`. Tiny 1-page PDF in the real viewer, then **100 replica pin buttons + 100 JPEG photos** (data-URL, `quality` 0.82). Pan / hover / replica popup / Record click for **8 min**. 60-minute idle sampler still running (`walkthu-heap-264`, harvest ~20:40 UTC).

Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`. Host `walkthru-ey6.pages.dev`.

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| `/try` PDF open | 1 | 6.54 MB | 738 | 641 | 12 | 48 |
| +100 pins +100 photos | 1 | 7.02 MB | 938 | 641 | 12 | 49 |
| PDF canvases ready | 1 | 7.79 MB | **962** | **808** | 12 | 50 |
| **t8** | 481 | 8.07 MB | **964** | **812** | 12 | 50 |
| idle 511 s | 511 | 8.08 MB | **958** | **811** | 12 | 50 |

Canvas-ready → t8 (**8.0 min**):

- DOM nodes **+2** (**0.25 / min**)
- Listeners **+4**
- Documents **+0**
- Network frozen at **50** / **0** fail
- Heap **+0.28 MB** (7.79 → 8.07; watch-254 was +1.09 MB to 9.41 MB; watch-234 was +0.34 MB to 8.42 MB). Still Chrome GC jitter, not a leftover-DOM leak.

Record click set `account-needed` (expected, no account). Pins stayed 100.

### Versus Plot #789

[Plot #789](https://github.com/IsaiahCalvo/Plot/issues/789) (closed; 30 min, 500 Devices / 60 Sheets):

| | Plot 30 min | Walkthru 8 min (`9aef86ac` live JS `app-DR9LaSYY.js`) |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**) | 7.79 → 8.07 MB (**+0.28 MB**) |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 962 → 964 (**0.25 / min**) |
| Listeners | 1,095 → **21,925** | 808 → 812 |
| Documents | 2 → 8 | 12 → 12 |

Not Plot’s leftover-DOM leak. #767 stays the **mount** cost of live `useFloating` trees, not a session leak. Do **not** close. Do not file a new memory issue. 60-min harvest still running. Older heap sessions left alive.

Raw: `watch-264-t8.json`, `watch-264-memory.jsonl` (sampler still appending).
