# Watch window 7 cycle 9 — 60-min heap harvest + transcription poll #769

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **241 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

## 60-min heap vs Plot #789

Same `/try` tab as watch-65 (`walkthu-heap-65`). Tiny PDF + 100 replica pins + 100 JPEG photos. 8 min interact, then idle. Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`. EXIT 0 at **3,604 s** (60.1 min, **89** samples). Last idle gap 3274→3604 s was one hung CDP sample; the metrics after it matched the plateau.

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| PDF open | 1 | 6.57 MB | 738 | 641 | 12 | 48 |
| +100 pins/photos | 1 | 6.80 MB | 938 | 641 | 12 | 49 |
| PDF canvases | 1 | 8.18 MB | 962 | 808 | 12 | 50 |
| **t8** | 481 | 8.38 MB | **964** | **812** | 12 | 50 |
| **last** | **3604** | **8.39 MB** | **958** | **811** | 12 | **50** |

t8 → last (**52.0 min** idle):

- Heap **+13,056 B**
- DOM **−6** (**−0.12 / min**)
- Listeners **−1**
- Documents **0**
- Network frozen at **50** / **0** fail

| | Plot #789 (30 min) | Walkthru 60.1 min (`d16d60b2` live JS `29e3048e`) |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**) | 8.18 → 8.39 MB, then **flat** |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 962 → 964 → **958** (**0 / min**) |
| Listeners | 1,095 → **21,925** | 808 → 812 → **811** |
| Documents | 2 → 8 | 12 → 12 |

Not Plot’s leftover-DOM leak. #767 stays the **mount** cost. Do **not** close. Do not file a leak.

## Transcription poll #769

`AI_JOB_POLL_INTERVAL_MS` still **4,000**. **15 HTTP / min** while a recording job is live. Not a websocket.

Unsigned `/api/walkthroughs/{id}/ai-jobs` **307 /auth** (n=6 TTFB 62–622 ms, median **257 ms**). Static `/` **57 ms**.

Do **not** close #769. Leftover `walkthrough` still CANCELED on tester `9a006e60` (`dpl_EqbBvPKor94YP4d7xtkzc6LdAHAa`).

Raw: `watch-68-heap.json`, `watch-68-heap.jsonl`, `watch-68-poll.json`
