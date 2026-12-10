# Watch window 8 close — 60-min heap harvest vs Plot #789

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,163 ms**
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest still watch-74 `4edef7b8` **CANCELED**. Last READY `956bcf95`. #763 stays open.

## 60-min heap vs Plot #789

Same `/try` tab as watch-74 (`walkthu-heap-74`). Tiny PDF + 100 replica pins + 100 JPEG photos. 8 min interact, then idle. Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`. EXIT 0 at **3,617 s** (60.3 min, **89** samples). Idle CDP gaps 2073→2399 s and 3270→3587 s; metrics after each matched the plateau (same hang as watch-54/68).

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| PDF open | 1 | 6.54 MB | 738 | 641 | 12 | 49 |
| +100 pins/photos | 1 | 6.81 MB | 938 | 641 | 12 | — |
| PDF canvases | 1 | 7.89 MB | 957 | 811 | 12 | 51 |
| **t8** | 481 | 8.07 MB | **964** | **812** | 12 | 51 |
| **last** | **3617** | **8.08 MB** | **958** | **811** | 12 | **51** |

t8 → last (**52.3 min** idle):

- Heap **+8,988 B**
- DOM **−6** (**−0.11 / min**)
- Listeners **−1**
- Documents **0**
- Network frozen at **51** / **0** fail

| | Plot #789 (30 min) | Walkthru 60.3 min (`d16d60b2` live JS `29e3048e`) |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**) | 7.89 → 8.08 MB, then **flat** |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 957 → 964 → **958** (**0 / min**) |
| Listeners | 1,095 → **21,925** | 811 → 812 → **811** |
| Documents | 2 → 8 | 12 → 12 |

Not Plot’s leftover-DOM leak. #767 stays the **mount** cost. Do **not** close. Do not file a leak.

Raw: `watch-78-heap.json`, `watch-78-heap.jsonl`
