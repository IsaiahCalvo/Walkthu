# Watch window 2, cycle 9 — 60-minute memory harvest vs Plot #789

`origin/master` still `e2712a0f` (KAL-906 phone layout, 05:12 UTC). Nightly still **0** deployments for that SHA. Latest READY still `qa-evidence` (`75961e30`). #811 still open (draft, 04:41). Other open PRs ignored. Closed in #759–#839: only [#830](https://github.com/IsaiahCalvo/Walkthu/issues/830). Nothing to re-measure.

Probe 6 finished. Same tab as watch-16 / watch-18: `/try` tiny PDF + 100 replica pins + 100 JPEG photos. 8 min pan/popup, then idle to 63.7 min. Chrome `Performance.getMetrics` after GC. Local preview `40c870b8`. Sampler EXIT 0.

## 63.7-minute session

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| PDF canvases ready | 32 | 8.82 MB | **1,127** | **997** | 12 | 42 |
| t8 (end of pan) | 510 | 9.58 MB | 1,127 | 997 | 12 | 42 |
| t42 (watch-18) | 2,546 | 9.58 MB | 1,127 | 997 | 12 | 42 |
| **t60** | **3,823** | **9.58 MB** | **1,127** | **997** | 12 | 42 |

From canvas-ready to t60 (**63.18 min**, 95 samples):

- DOM **+0** (**0 / min**)
- Listeners **+0**
- Documents **+0**
- Network **+0** (frozen at 42)
- Heap **+0.76 MB** in the first 8 min, then **−392 B** over the next 55 min of idle

Pins stayed 100. Two canvases. No extra documents, no reconnect storm on this `/try` tab (blob URL, no signed-URL refresh).

## Versus Plot #789 (30 min)

| | Plot 30 min | Walkthru 63.7 min |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB | 8.82 → 9.58 MB, then flat |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 1,127 → 1,127 (**0 / min**) |
| Listeners | 1,095 → **21,925** | 997 → 997 |

Walkthru’s open `/try` viewer is **not** Plot’s leftover-DOM leak. #767 is still the **mount** cost of 1,000 `useFloating` trees. Do not close. Closed tester #432 stays closed (this `/try` blob URL never hits the 30–60 s sign timer).

Raw: `watch-19-summary.json`, `watch-19.jsonl`, `watch-19-snap.json`.
