# Watch window 51 cycle 6 — Memory vs Plot #789 (t8; 60-min still running)

`origin/master` still **`e3b9e553`** (#1129 KAL-953 Fit page). Nightly latest listed READY of `b4ce9f30`; current master Nightly **CANCELED** (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js` (**744,866 B / 226,042 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. Fast 3G first control last **5,705 ms** (watch-502). `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium still in the deploy
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest Function, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,705 ms** on `app-CWmCmblv.js` (watch-502)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): cmaps 404 no-store
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-502 `43e0b9dd` **CANCELED** (`dpl_6Bi9iyLxD7xwSqJ2Qqs6rZ948fZc`). Watch-499 / watch-500 / watch-503 leftover never listed. Current master leftover `e3b9e553` **CANCELED** (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`). Last READY `956bcf95`. #763 stays open.

## Memory (production `/try`)

Device walks still ship `nodes: []`. Tiny 1-page PDF in the real viewer, then **100 replica pin buttons + 100 JPEG photos** (data-URL, `quality` 0.82). Pan / hover / replica popup / Record click for **8 min**. 60-minute idle sampler still running (`walkthu-heap-504`, harvest ~20:20 UTC). Do not reuse dead `walkthu-heap-494`, `walkthu-heap-484`, `walkthu-heap-474`, `walkthu-heap-464`, `walkthu-heap-454`, `walkthu-heap-444`, or `walkthu-heap-434`. Older heap sessions left alive.

Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`. Host `walkthru-ey6.pages.dev`. Live JS `app-CWmCmblv.js`.

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| `/try` PDF open | 1 | 6.95 MB | 757 | 676 | 12 | 63 |
| +100 pins +100 photos | 1 | 7.11 MB | 957 | 678 | 12 | 64 |
| PDF canvases ready | 1 | 8.34 MB | **977** | **853** | 12 | 65 |
| **t8** | 481 | 8.62 MB | **984** | **854** | 12 | 65 |
| idle 511 s | 511 | 8.62 MB | **978** | **853** | 12 | 65 |

Canvas-ready → t8 (**8.0 min**):

- DOM nodes **+7** (**0.87 / min**)
- Listeners **+1**
- Documents **+0**
- Network frozen at **65** / **0** fail
- Heap **+275,192 B** (8.34 → 8.62; watch-494 was +418,212 B 8.57 → 8.98). Chrome GC jitter, not a leftover-DOM leak (idle-511s DOM back to **978**).

Pins stayed 100. Two canvases at canvas-ready and at t8. Record click showed `account-needed` (signed-out `/try`).

### Versus Plot #789

[Plot #789](https://github.com/IsaiahCalvo/Plot/issues/789) (closed; 30 min, 500 Devices / 60 Sheets):

| | Plot 30 min | Walkthru 8 min (`e3b9e553` live JS `app-CWmCmblv.js`) |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**) | 8.34 → 8.62 MB (**+0.28 MB**) |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 977 → 984 (**0.87 / min**) |
| Listeners | 1,095 → **21,925** | 853 → 854 |
| Documents | 2 → 8 | 12 → 12 |

Not Plot’s leftover-DOM leak. #767 stays the **mount** cost of live `useFloating` trees, not a session leak. Do **not** close. Do not file a new memory issue. 60-min harvest still running.

Raw: `watch-504-t8.json`, `watch-504-memory.jsonl` (sampler still appending).
