# Watch window 40 cycle 6 — Memory vs Plot #789 (t8; 60-min still running)

`origin/master` still **`7efa49e2`** (#1124 KAL-953 phone engine plan tools). Nightly latest listed READY of `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED**. Live Pages still `app-CezY70Fr.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,702 ms** on `app-CezY70Fr.js` (watch-392)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-393 `179a2490` **CANCELED** (`dpl_DcaptZk5Uwhje8iJaAEfEZm4WR9D`). Current master leftover `7efa49e2` **CANCELED**. Last READY `956bcf95`. #763 stays open.

## Memory (production `/try`)

Device walks still ship `nodes: []`. Tiny 1-page PDF in the real viewer, then **100 replica pin buttons + 100 JPEG photos** (data-URL, `quality` 0.82). Pan / hover / replica popup / Record click for **8 min**. 60-minute idle sampler still running (`walkthu-heap-394`, harvest ~11:20 UTC).

Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`. Host `walkthru-ey6.pages.dev`.

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| `/try` PDF open | 1 | 6.99 MB | 757 | 676 | 12 | 63 |
| +100 pins +100 photos | 1 | 7.14 MB | 957 | 678 | 12 | 65 |
| PDF canvases ready | 1 | 8.59 MB | **981** | **850** | 12 | 65 |
| **t8** | 481 | 8.89 MB | **983** | **854** | 12 | 65 |
| idle 511 s | 511 | 8.90 MB | **977** | **853** | 12 | 65 |

Canvas-ready → t8 (**8.0 min**):

- DOM nodes **+2** (**0.25 / min**)
- Listeners **+4**
- Documents **+0**
- Network frozen at **65** / **0** fail (was 51 on `app-BgyHRw60.js`; extra hashed chunks, not a leak)
- Heap **+0.30 MB** (8.59 → 8.89; watch-384 was +0.44 MB 7.96 → 8.39). Still Chrome GC jitter, not a leftover-DOM leak.

Pins stayed 100. Two canvases by t8. Record click showed `account-needed` (signed-out `/try`).

### Versus Plot #789

[Plot #789](https://github.com/IsaiahCalvo/Plot/issues/789) (closed; 30 min, 500 Devices / 60 Sheets):

| | Plot 30 min | Walkthru 8 min (`7efa49e2` live JS `app-CezY70Fr.js`) |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**) | 8.59 → 8.89 MB (**+0.30 MB**) |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 981 → 983 (**0.25 / min**) |
| Listeners | 1,095 → **21,925** | 850 → 854 |
| Documents | 2 → 8 | 12 → 12 |

Not Plot’s leftover-DOM leak. #767 stays the **mount** cost of live `useFloating` trees, not a session leak. Do **not** close. Do not file a new memory issue. 60-min harvest still running. Older heap sessions left alive.

Raw: `watch-394-t8.json`, `watch-394-memory.jsonl` (sampler still appending).
