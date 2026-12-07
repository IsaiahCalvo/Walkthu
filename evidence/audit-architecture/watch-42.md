# Watch window 5, cycle 3 — master `51516af5` (#884 + #887)

`origin/master` moved **`01bd22ac` → `51516af5`** (Office/Visio/Teams `#887`, stylus palm `#884`). Nightly **0** of that SHA. Live Pages now `app-BAPR-VPm.js`. #811 still draft 04:41. Leftover `walkthrough` still **CANCELED**.

#887 / #884 are product. They do **not** close #759–#868 or #886.

| Check | Live |
| --- | --- |
| Home HTML | still modulepreloads `vendor-editor` **494,148 B** + `vendor-pdfjs` **420,381 B** (#761) |
| `app-BAPR-VPm.js` | **515,135 B** (was 510,948) |
| `walkthrough-viewer-Bx_guOWx.js` | **987,105 B** idle-preload target |
| `/cmaps/Adobe-Japan1-0.bcmap` | 200, 225 B, **`max-age=0`**, TTFB **309 ms** (#886) |
| `/embedpdf/pdfium.wasm` | 200, **4,626,775 B**, `max-age=0` (#764) |
| `stroke-layer.tsx` | **6,839** lines (was 6,858); `PageStrokeOverlay` **4,827** (#768) |

New Office code is **lazy**, not Home:

| Chunk | Bytes | When |
| --- | ---: | --- |
| `pptx-export-C6wExitv.js` | **275,993** | PowerPoint export from the viewer |
| `visio-import-CJTpkKeH.js` | **19,929** | drop a `.vsdx` |
| `@microsoft/teams-js` | dynamic import on `/teams` only | `/teams` is SPA HTML **2,650 B** |
| `heic-decode` | **1,460,801** | still lazy (#779) |
| `jszip.min` | 96,024 | viewer |
| `vendor-pdflib` | 425,178 | already known |

`functions/[[path]].ts` and `_headers` only add Teams `frame-ancestors`. Cmap cache unchanged.

Raw: `watch-42.json`.
