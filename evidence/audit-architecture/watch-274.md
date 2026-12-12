# Watch window 28 cycle 6 — Memory vs Plot #789 (t8; 60-min still running)

`origin/master` still **`f930af27`** (#1038 controls match Survey). Nightly READY of that SHA (`dpl_8jqjNfTmb2KqxNm6fvMw3shN4kgo`). Live Pages still `app-tod6Q-1O.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **250 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,266 ms** (watch-272)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-273 `71378d34` **CANCELED** (`dpl_4cCRLu9RuPayxmjZSSKLCXz4ssk2`). Last READY `956bcf95`. #763 stays open.

## Memory (production `/try`)

Device walks still ship `nodes: []`. Tiny 1-page PDF in the real viewer, then **100 replica pin buttons + 100 JPEG photos** (data-URL, `quality` 0.82). Pan / hover / replica popup / Record click for **8 min**. 60-minute idle sampler still running (`walkthu-heap-274`, harvest ~23:40 UTC).

Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`. Host `walkthru-ey6.pages.dev`.

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| `/try` PDF open | 1 | 6.57 MB | 739 | 639 | 12 | 49 |
| +100 pins +100 photos | 1 | 6.63 MB | 939 | 641 | 12 | 50 |
| PDF canvases ready | 1 | 8.28 MB | **958** | **811** | 12 | 51 |
| **t8** | 481 | 9.42 MB | **965** | **812** | 12 | 51 |
| idle 511 s | 511 | 9.43 MB | **959** | **811** | 12 | 51 |

Canvas-ready → t8 (**8.0 min**):

- DOM nodes **+7** (**0.88 / min**)
- Listeners **+1**
- Documents **+0**
- Network frozen at **51** / **0** fail
- Heap **+1.14 MB** (8.28 → 9.42; watch-264 was +0.28 MB to 8.07 MB; watch-254 was +1.09 MB to 9.41 MB). Still Chrome GC jitter, not a leftover-DOM leak.

Pins stayed 100. Two canvases.

### Versus Plot #789

[Plot #789](https://github.com/IsaiahCalvo/Plot/issues/789) (closed; 30 min, 500 Devices / 60 Sheets):

| | Plot 30 min | Walkthru 8 min (`f930af27` live JS `app-tod6Q-1O.js`) |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**) | 8.28 → 9.42 MB (**+1.14 MB**) |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 958 → 965 (**0.88 / min**) |
| Listeners | 1,095 → **21,925** | 811 → 812 |
| Documents | 2 → 8 | 12 → 12 |

Not Plot’s leftover-DOM leak. #767 stays the **mount** cost of live `useFloating` trees, not a session leak. Do **not** close. Do not file a new memory issue. 60-min harvest still running. Older heap sessions left alive.

Raw: `watch-274-t8.json`, `watch-274-memory.jsonl` (sampler still appending).
