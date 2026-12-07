# Watch window 3, cycle 5 — `stroke-layer.tsx` still 6,858 lines (#768)

`origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. #811 still open (draft, 04:41). Nothing in #759–#839 to close.

Probe: line counts on `origin/master` `stroke-layer.tsx` and the production `walkthrough-viewer` chunk.

## File

| | Count |
| --- | ---: |
| `stroke-layer.tsx` | **6,858** lines / 266 KiB |
| `PageStrokeOverlay` (one function) | **4,842** lines (1628–6470) |
| `StrokeLayer` | 1,019 lines |
| Folder `stroke-layer/` | 85 files, 24,568 lines |

Unchanged vs the original write-up. Statically imported from `walkthrough-viewer-canvas-layer.tsx` into `walkthrough-viewer-CgvA_V21.js`:

- Raw **977,589** B
- gzip-9 **286,812** B (**280 KiB**)
- **Not** a Home modulepreload (Home still preloads TipTap + PDF.js: #761)

Splitting the 4,842-line overlay would not change Home TTI. It would make the walk-open chunk reviewable and let later code-splits land. Do not close #768. Not a top-15 row.

Raw: `watch-25-stroke.json`.
