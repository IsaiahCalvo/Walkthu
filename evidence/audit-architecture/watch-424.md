# Watch window 43 cycle 6 — Memory vs Plot #789 (t8; 60-min still running)

`origin/master` still **`70b23b53`** (#1128 KAL-957 sign-in stall). Nightly latest listed READY of `b4ce9f30`; current master Nightly **CANCELED** (`dpl_5F14thJDCVepJMQZvEUb7ujP7be4`). Live Pages still `app-CvGg6GTN.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0` (`/pdfium.wasm` is SPA HTML 8,971 B)
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **268 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,676 ms** on `app-BxAHGJD4.js` (watch-422); live JS still `app-CvGg6GTN.js`
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-423 `d3f3148f` **CANCELED** (`dpl_EW824AMBqfvCybdxT3v7AuYxrTL3`). Current master leftover `70b23b53` **CANCELED** (`dpl_6UkrxjFRm2WqhW3Wb7SPBdwBCfJu`). Last READY `956bcf95`. #763 stays open.

## Memory (production `/try`)

Device walks still ship `nodes: []`. Tiny 1-page PDF in the real viewer, then **100 replica pin buttons + 100 JPEG photos** (data-URL, `quality` 0.82). Pan / hover / replica popup / Record click for **8 min**. 60-minute idle sampler still running (`walkthu-heap-424`, harvest ~20:21 UTC). Do not reuse dead `walkthu-heap-414`. Older heap sessions left alive.

Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`. Host `walkthru-ey6.pages.dev`. Live JS `app-CvGg6GTN.js`.

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| `/try` PDF open | 1 | 6.76 MB | 753 | 675 | 12 | 61 |
| +100 pins +100 photos | 1 | 6.98 MB | 953 | 675 | 12 | 62 |
| PDF canvases ready | 1 | 8.52 MB | **977** | **853** | 12 | 64 |
| **t8** | 481 | 8.46 MB | **984** | **854** | 12 | 64 |
| idle 511 s | 511 | 8.47 MB | **978** | **853** | 12 | 64 |

Canvas-ready → t8 (**8.0 min**):

- DOM nodes **+7** (**0.88 / min**)
- Listeners **+1**
- Documents **+0**
- Network frozen at **64** / **0** fail
- Heap **−55,564 B** (8.52 → 8.46; watch-414 was +0.46 MB 8.49 → 8.95). Chrome GC jitter, not a leftover-DOM leak.

Pins stayed 100. Two canvases by t8. Record click showed `account-needed` (signed-out `/try`).

### Versus Plot #789

[Plot #789](https://github.com/IsaiahCalvo/Plot/issues/789) (closed; 30 min, 500 Devices / 60 Sheets):

| | Plot 30 min | Walkthru 8 min (`70b23b53` live JS `app-CvGg6GTN.js`) |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**) | 8.52 → 8.46 MB (**−0.06 MB**) |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 977 → 984 (**0.88 / min**) |
| Listeners | 1,095 → **21,925** | 853 → 854 |
| Documents | 2 → 8 | 12 → 12 |

Not Plot’s leftover-DOM leak. #767 stays the **mount** cost of live `useFloating` trees, not a session leak. Do **not** close. Do not file a new memory issue. 60-min harvest still running.

Raw: `watch-424-t8.json`, `watch-424-memory.jsonl` (sampler still appending).
