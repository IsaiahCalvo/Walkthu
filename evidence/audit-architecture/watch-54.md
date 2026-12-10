# Watch window 6 cycle 10 — 60-min heap harvest, #783 jsdom, #768 stroke-layer

`origin/master` still **`29e3048e`**. Nightly READY of that SHA (`dpl_4W8Qpp1yWLqnhb5GynAGr4zpHmg5`). `qa-evidence` Nightly **BLOCKED**. Live Pages `app-B0Zvs1pa.js`. No live sign-in. No product PR.

Nothing in #759–#891 to close this tick:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` still **4,626,775 B**
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): `/manifest.webmanifest` **473 B**, Function (this tick TTFB **59 ms**)
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): 1280 px cards remain
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` still **404 no-store**, TTFB **318 ms**

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) is filed (on-device Whisper base.en). No new WER/timing this tick — no comment there.

## 60-min heap vs Plot #789

Same `/try` tab as watch-50 (`walkthu-heap-60`). Tiny PDF + 100 replica pins + 100 JPEG photos. 8 min interact, then idle. Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`. EXIT 0 at **3,666 s** (61.1 min, **86** samples). Last idle gap 3124→3666 s was one hung CDP sample; the metrics after it matched the plateau.

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| PDF open | 1 | 6.57 MB | 738 | 641 | 12 | 49 |
| +100 pins/photos | 1 | 6.88 MB | 938 | 641 | 12 | 50 |
| PDF canvases | 1 | 8.31 MB | 958 | 811 | 12 | 51 |
| **t8** | 481 | 9.41 MB | **964** | **812** | 12 | 51 |
| **last** | **3666** | **9.41 MB** | **958** | **811** | 12 | **51** |

t8 → last (**53.1 min** idle):

- Heap **+8,976 B**
- DOM **−6** (**−0.11 / min**)
- Listeners **−1**
- Documents **0**
- Network frozen at **51** / **0** fail

| | Plot #789 (30 min) | Walkthru 61 min (`29e3048e`) |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**) | 8.31 → 9.41 MB, then **flat** |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 958 → 964 → **958** (**0 / min**) |
| Listeners | 1,095 → **21,925** | 811 → 812 → **811** |
| Documents | 2 → 8 | 12 → 12 |

Not Plot’s leftover-DOM leak. [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767) stays the **mount** cost of live `useFloating` trees, not a session leak. Do **not** close.

Raw: `watch-54-heap.json`, `watch-54-heap.jsonl`.

## #783 jsdom

`npx vitest run` in `apps/web` on this audit machine, `29e3048e`:

| | Pass 1 | Watch-22 | **This run** |
| --- | ---: | ---: | ---: |
| Wall | 277.3 s | 208.6 s | **208.3 s** |
| Files | 714 | 714 | **714** |
| Tests | 4,179 | 4,179 | **4,179** (4,177 pass, **2 fail**) |
| jsdom pragma | — | 304 | **304** |
| default node | — | 403 | **403** |
| explicit node pragma | — | 7 | **7** |

Per-file isolate (`endTime - startTime`):

| Env | Files | Median | p90 | Max |
| --- | ---: | ---: | ---: | ---: |
| jsdom | 304 | **160 ms** | 523 ms | 2,473 ms (`stroke-layer-shapes.test.tsx`) |
| node (default) | 403 | **8.2 ms** | 99 ms | 28,009 ms (`annotation-mutation-postgres.test.ts`) |
| node pragma | 7 | 3.3 ms | 132 ms | 278 ms |

jsdom still costs about **150 ms extra each**. Slowest files are **node** postgres tests, not jsdom. Default `environment` is already `node`. The tax is the 304 pragmas plus Vitest `isolate: true`.

Microbench (same 5+5 files × 3 as watch-22):

| | Median wall |
| --- | ---: |
| 5 node files | **0.97 s** |
| 5 jsdom files | **2.48 s** |
| delta | **+1.51 s** |

Two failures still in `send-to-plot-menu-item.test.tsx` (`expect.any(Blob)` vs a real `Blob`). Not this issue. Do **not** close #783.

Raw: `watch-54-jsdom-summary.json`, `watch-54-micro.json`.

## #768 stroke-layer

`apps/web/src/components/viewer/stroke-layer/stroke-layer.tsx` on `origin/master` (`29e3048e`):

| | Watch-42 (`51516af5`) | **This run** |
| --- | ---: | ---: |
| File lines | 6,839 | **6,839** |
| File bytes | — | **265,962** |
| `PageStrokeOverlay` | 4,827 | **4,824** (lines 1624–6447) |
| Folder files / lines | — | **90 / 24,871** |

Live walk chunk `walkthrough-viewer-j0oMcbKf.js` **944,759** raw / **276,312** gzip (`max-age=31536000`). **Not** a Home modulepreload (Home still preloads TipTap + PDF.js: #761). Splitting it would not move Home TTI. Do **not** close.

Raw: `watch-54-stroke.json`.
