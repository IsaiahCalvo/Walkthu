# Watch window 38 cycle 6 — Memory vs Plot #789 (t8; 60-min still running)

`origin/master` still **`e3d5943d`** (#1047 hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages still `app-BgyHRw60.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **230 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,288 ms** (watch-372)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-372 `181c27f2` **CANCELED** (`dpl_AoAi6zo1ZS8Yd1tUvfoJ9417rRrs`). Watch-373 `c35fe76e` not listed yet. Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys. #763 stays open.

## Memory (production `/try`)

Device walks still ship `nodes: []`. Tiny 1-page PDF in the real viewer, then **100 replica pin buttons + 100 JPEG photos** (data-URL, `quality` 0.82). Pan / hover / replica popup / Record click for **8 min**. 60-minute idle sampler still running (`walkthu-heap-374`, harvest ~06:00 UTC).

Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`. Host `walkthru-ey6.pages.dev`.

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| `/try` PDF open | 1 | 6.57 MB | 721 | 639 | 11 | 48 |
| +100 pins +100 photos | 1 | 6.73 MB | 921 | 641 | 11 | 49 |
| PDF canvases ready | 1 | 7.96 MB | **963** | **808** | 12 | 50 |
| **t8** | 481 | 8.40 MB | **965** | **812** | 12 | 50 |
| idle 511 s | 511 | 8.41 MB | **959** | **811** | 12 | 50 |

Canvas-ready → t8 (**8.0 min**):

- DOM nodes **+2** (**0.25 / min**)
- Listeners **+4**
- Documents **+0**
- Network frozen at **50** / **0** fail
- Heap **+0.44 MB** (7.96 → 8.40; watch-364 was +0.11 MB 7.94 → 8.05; watch-354 +0.36 MB). Still Chrome GC jitter, not a leftover-DOM leak.

Pins stayed 100. Two canvases by t8. Record click showed `account-needed` (signed-out `/try`).

### Versus Plot #789

[Plot #789](https://github.com/IsaiahCalvo/Plot/issues/789) (closed; 30 min, 500 Devices / 60 Sheets):

| | Plot 30 min | Walkthru 8 min (`e3d5943d` live JS `app-BgyHRw60.js`) |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**) | 7.96 → 8.40 MB (**+0.44 MB**) |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 963 → 965 (**0.25 / min**) |
| Listeners | 1,095 → **21,925** | 808 → 812 |
| Documents | 2 → 8 | 12 → 12 |

Not Plot’s leftover-DOM leak. #767 stays the **mount** cost of live `useFloating` trees, not a session leak. Do **not** close. Do not file a new memory issue. 60-min harvest still running. Older heap sessions left alive.

Raw: `watch-374-t8.json`, `watch-374-memory.jsonl` (sampler still appending).
