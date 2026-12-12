# Watch window 27 cycle 9 — transcription poll #769 + 60-min heap harvest

`origin/master` **moved** `648fb23a` → **`22c24103`** (#1037 KAL-925: Node side panel notes, Home thumbnail Nodes, Undo behind dialogs). Nightly latest listed READY still `7c2952b2` (`dpl_961xn84ZkuYD9VA6Vh1GY8qdg7Jo`); `648fb23a` and `22c24103` not listed yet. Live Pages now `app-DZtEe8-M.js` (**597,094 B raw / 177,956 B gzip9**; same raw size as `app-BVp-G5_M.js`, different bytes). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. #1037 is not a poll or preload fix:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **564 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,176 ms** on `app-DR9LaSYY.js` (watch-262)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-266 `09221e23` **CANCELED** (`dpl_8Fv4R5yGy8KaazbLzob5v9CaGrtX`). Last READY `956bcf95`. #763 stays open.

## Transcription poll

`AI_JOB_POLL_INTERVAL_MS` still **4,000** on `22c24103`. **15 HTTP / min** while `transcriptionJob.presentation.isActive`. Not a websocket. Interval does **not** run on idle `/try` (no recording / no active job).

Unsigned `/api/walkthroughs/{id}/ai-jobs?surface=transcription&sourceTable=audio_recordings&sourceId=recording-1&limit=1`:

| | HTTP | TTFB |
| --- | ---: | --- |
| n=6 | **307 /auth** | first **266 ms**, later **53–323 ms**, median **156 ms** |
| static `/` | 200 | first **74 ms**, median **73 ms** |

Production `/try` idle **36.3 s**: **0** `/ai-jobs` (22 other requests). Heap `/try` net frozen at **50** over **60.2 min** (no poll there either).

A 10-minute transcribe is still **150** Function hits. Stop this poll before CF $ (it is **78%** of Function count at 10 DAU with jobs). Do **not** close #769.

## 60-min heap harvest vs Plot #789

Same `/try` tab as watch-264 (`walkthu-heap-264`). Tiny PDF + 100 replica pins + 100 JPEG photos. 8 min interact, then idle. Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`. Summary written at **3,613 s** (60.2 min, **90** samples). Sampler process exited 0; session left alive after the summary write.

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| PDF open | 1 | 6.54 MB | 738 | 641 | 12 | 48 |
| +100 pins/photos | 1 | 7.02 MB | 938 | 641 | 12 | 49 |
| PDF canvases | 1 | 7.79 MB | 962 | 808 | 12 | 50 |
| **t8** | 481 | 8.07 MB | **964** | **812** | 12 | 50 |
| **last** | **3613** | **8.08 MB** | **958** | **811** | 12 | **50** |

t8 → last (**52.2 min** idle):

- Heap **+8,960 B**
- DOM **−6** (**−0.11 / min**)
- Listeners **−1**
- Documents **0**
- Network frozen at **50** / **0** fail

| | Plot #789 (30 min) | Walkthru 60.2 min (`walkthu-heap-264`; live JS moved during idle) |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**) | 7.79 → 8.07 MB, then **flat** |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 962 → 964 → **958** (**0 / min**) |
| Listeners | 1,095 → **21,925** | 808 → 812 → **811** |
| Documents | 2 → 8 | 12 → 12 |

Not Plot’s leftover-DOM leak. #767 stays the **mount** cost. Do **not** close. Do not file a leak. Session left alive.

Raw: `watch-267-poll.json`, `watch-267-heap.json`, `watch-267-heap.jsonl`
