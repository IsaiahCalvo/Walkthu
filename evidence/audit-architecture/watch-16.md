# Watch window 2, cycle 6 — Memory vs Plot #789

`origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. Latest READY still `qa-evidence`. #811 still open (draft, 04:41). Closed in #759–#839: only [#830](https://github.com/IsaiahCalvo/Walkthu/issues/830) (SSO, not planned). Nothing to re-measure.

No live sign-in. `/try` device walks ship `nodes: []`; placing Nodes needs an account. This run opened a tiny PDF in the real `/try` viewer, then injected **100 pin buttons + 100 JPEG photos** (2.5 KiB data-URL each, `quality` 0.82) into the pin overlay. Then pan (wheel), open/close a replica popup, hover pins, and click Record for **8 minutes**. A **60-minute** idle sampler is still running on the same tab for the next tick.

Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`. Local `vite preview` `40c870b8` at `http://127.0.0.1:4173`.

## Limits

- Not a signed-in 100-Node walk. Replica pins are DOM, not `PinHoverTooltip` / `useFloating` (that mount cost is already #767 / pass 4).
- Tiny 1-page PDF, not a 60-page job. Two canvases after PDF.js paints.
- Clicking the canvas did **not** show `account-needed` (pin tool was not selected). Record toggle is visible.

## 8-minute session (interactive)

| Sample | s | JS heap | DOM nodes | listeners | documents | canvases |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `/try` PDF open | 3 | 6.41 MB | 704 | 628 | 12 | 0 |
| +100 pins +100 photos | 3 | 6.71 MB | 1,106 | 827 | 12 | 0 |
| PDF canvases ready | 32 | 8.82 MB | **1,127** | **997** | 12 | 2 |
| GC dip | 241 | 8.69 MB | 1,127 | 997 | 12 | 2 |
| **t8** | 510 | 9.58 MB | **1,127** | **997** | 12 | 2 |

From canvas-ready to t8 (**8.5 min** of pan / popup / hover):

- DOM nodes **+0** (**0 / min**)
- Listeners **+0**
- Documents **+0**
- Network frozen at **42** requests / **0** fail
- Heap **+0.76 MB** (sawtooth; GC at 4 min dropped 9.38 → 8.69 MB)

Pins stayed at 100. Photos 100 or 101 while the replica popup held a clone.

## Versus Plot #789

[Plot #789](https://github.com/IsaiahCalvo/Plot/issues/789) (30 min, 500 Devices / 60 Sheets, Nightly `85c5d4a9b`):

| | Plot 30 min | Walkthru 8.5 min |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**, not a classic leak) | 8.82 → 9.58 MB (**+0.76 MB** sawtooth) |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 1,127 → 1,127 (**0 / min**) |
| Listeners | 1,095 → **21,925** | 997 → 997 |
| Documents | 2 → 8 | 12 → 12 |

Walkthru’s open `/try` viewer plus 100 replica pins is **not** Plot’s leftover-DOM leak. Idle Home was already flat (watch-4: **+611 B/min**, 126 nodes). #767 is still the **mount** cost of 1,000 live `useFloating` trees (~230 ms at 4× CPU), not a 60-minute node leak.

Do not close #767. Do not file a new memory issue from this tick.

Raw: `watch-16.json`, `watch-16.jsonl`. 60-minute harvest still running (`walkthu-heap-60`).
