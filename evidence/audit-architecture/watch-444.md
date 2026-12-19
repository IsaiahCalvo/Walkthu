# Watch window 45 cycle 6 — Memory vs Plot #789 (t8; 60-min still running)

`origin/master` still **`e3b9e553`** (#1129 KAL-953 Fit page). Nightly latest listed READY of `b4ce9f30`; current master Nightly **CANCELED** (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js` (**744,866 B / 226,042 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. Fast 3G first control last **5,768 ms** (watch-442). `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0` (`/pdfium.wasm` is SPA HTML 8,971 B)
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,768 ms** on `app-CWmCmblv.js` (watch-442)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-443 `089bb456` **CANCELED** (`dpl_CsxrFYrwxi5rbbtPoX8XGfNxFhdE`). Current master leftover `e3b9e553` **CANCELED** (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`). Last READY `956bcf95`. #763 stays open.

## Memory (production `/try`)

Device walks still ship `nodes: []`. Tiny 1-page PDF in the real viewer, then **100 replica pin buttons + 100 JPEG photos** (data-URL, `quality` 0.82). Pan / hover / replica popup / Record click for **8 min**. 60-minute idle sampler still running (`walkthu-heap-444`, harvest ~02:21 UTC). Do not reuse dead `walkthu-heap-434`. Older heap sessions left alive.

Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`. Host `walkthru-ey6.pages.dev`. Live JS `app-CWmCmblv.js`.

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| `/try` PDF open | 1 | 6.99 MB | 757 | 676 | 12 | 63 |
| +100 pins +100 photos | 1 | 7.15 MB | 957 | 678 | 12 | 64 |
| PDF canvases ready | 1 | 8.93 MB | **978** | **853** | 12 | 65 |
| **t8** | 481 | 9.98 MB | **984** | **854** | 12 | 65 |
| idle 511 s | 511 | 9.99 MB | **978** | **853** | 12 | 65 |

Canvas-ready → t8 (**8.0 min**):

- DOM nodes **+6** (**0.75 / min**)
- Listeners **+1**
- Documents **+0**
- Network frozen at **65** / **0** fail
- Heap **+1,050,856 B** (8.93 → 9.98; watch-434 was +228,484 B 8.38 → 8.61). Chrome GC jitter, not a leftover-DOM leak (idle-511s DOM back to **978**).

Pins stayed 100. Two canvases by t8. Record click showed `account-needed` (signed-out `/try`).

### Versus Plot #789

[Plot #789](https://github.com/IsaiahCalvo/Plot/issues/789) (closed; 30 min, 500 Devices / 60 Sheets):

| | Plot 30 min | Walkthru 8 min (`e3b9e553` live JS `app-CWmCmblv.js`) |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**) | 8.93 → 9.98 MB (**+1.05 MB**) |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 978 → 984 (**0.75 / min**) |
| Listeners | 1,095 → **21,925** | 853 → 854 |
| Documents | 2 → 8 | 12 → 12 |

Not Plot’s leftover-DOM leak. #767 stays the **mount** cost of live `useFloating` trees, not a session leak. Do **not** close. Do not file a new memory issue. 60-min harvest still running.

Raw: `watch-444-t8.json`, `watch-444-memory.jsonl` (sampler still appending).
