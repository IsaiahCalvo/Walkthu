# Watch window 2, cycle 8 — 42-minute memory harvest vs Plot #789

`origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. Latest READY still `qa-evidence` (`75961e30`). #811 still open (draft, 04:41). Other open PRs ignored (#822 invite, older mobile drafts). Closed in #759–#839: only [#830](https://github.com/IsaiahCalvo/Walkthu/issues/830). Nothing to re-measure.

Probe 6 harvest. Same tab as watch-16: `/try` tiny PDF + 100 replica pins + 100 JPEG photos. 8 min pan/popup, then idle. Chrome `Performance.getMetrics` after GC. Local preview `40c870b8`. Sampler still running toward 60 min.

## 42-minute session

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| PDF canvases ready | 32 | 8.82 MB | **1,127** | **997** | 12 | 42 |
| t8 (end of pan) | 510 | 9.58 MB | 1,127 | 997 | 12 | 42 |
| **t42** | 2,546 | 9.58 MB | **1,127** | **997** | 12 | 42 |

From canvas-ready to t42 (**41.9 min**):

- DOM **+0** (**0 / min**)
- Listeners **+0**
- Documents **+0**
- Network **+0** (frozen at 42)
- Heap **+0.76 MB** in the first 8 min, then **0** for the next 34 min of idle (9.581 → 9.581 MB)

Pins stayed 100. Two canvases. 64 samples.

## Versus Plot #789 (30 min)

| | Plot 30 min | Walkthru 42 min |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB | 8.82 → 9.58 MB, then flat |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 1,127 → 1,127 (**0 / min**) |
| Listeners | 1,095 → **21,925** | 997 → 997 |

Walkthru’s open `/try` viewer is **not** Plot’s leftover-DOM leak. #767 is still the **mount** cost of 1,000 `useFloating` trees. Do not close. 60-minute sample still running (~10:26 UTC).

Raw: `watch-18-summary.json`, `watch-18.jsonl`.
