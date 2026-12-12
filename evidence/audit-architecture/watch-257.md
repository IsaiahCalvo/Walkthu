# Watch window 26 cycle 9 — transcription poll #769 + 60-min heap harvest

`origin/master` still **`611fe5b0`** (#1039 Home tabs). Nightly READY of that SHA (`dpl_DPWEFonYKcFeTkZRBrN9LLziGmuM`). Live Pages still `app-BvuSBtDw.js`. Home still modulepreloads editor + pdfjs. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **535 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,175 ms** on previous JS (watch-252)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY; `611fe5b0` READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-254 `1b204e24` **CANCELED** (`dpl_CrmmD7pUbB3Gpk3ZnYECXCXn6MzH`). Watch-255 `29557133` and watch-256 `3c350adc` not listed yet. Last READY `956bcf95`. #763 stays open.

## Transcription poll

`AI_JOB_POLL_INTERVAL_MS` still **4,000** on `611fe5b0`. **15 HTTP / min** while `transcriptionJob.presentation.isActive`. Not a websocket. Interval does **not** run on idle `/try` (no recording / no active job).

Unsigned `/api/walkthroughs/{id}/ai-jobs?surface=transcription&sourceTable=audio_recordings&sourceId=recording-1&limit=1`:

| | HTTP | TTFB |
| --- | ---: | --- |
| n=6 | **307 /auth** | first **338 ms**, later **58–526 ms**, median **215 ms** |
| static `/` | 200 | first **44 ms**, median **42 ms** |

Production `/try` idle **36.2 s**: **0** `/ai-jobs` (22 other requests). Heap `/try` net frozen at **51** over **60.3 min** (no poll there either).

A 10-minute transcribe is still **150** Function hits. Stop this poll before CF $ (it is **78%** of Function count at 10 DAU with jobs). Do **not** close #769.

## 60-min heap harvest vs Plot #789

Same `/try` tab as watch-254 (`walkthu-heap-254`). Tiny PDF + 100 replica pins + 100 JPEG photos. 8 min interact, then idle. Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`. Summary written at **3,617 s** (60.3 min, **89** samples). Sampler process exited 0; session left alive after the summary write.

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| PDF open | 1 | 6.56 MB | 738 | 639 | 12 | 49 |
| +100 pins/photos | 1 | 6.81 MB | 938 | 641 | 12 | 50 |
| PDF canvases | 1 | 8.32 MB | 957 | 811 | 12 | 51 |
| **t8** | 481 | 9.41 MB | **964** | **812** | 12 | 51 |
| **last** | **3617** | **9.41 MB** | **958** | **811** | 12 | **51** |

t8 → last (**52.3 min** idle):

- Heap **+8,960 B**
- DOM **−6** (**−0.11 / min**)
- Listeners **−1**
- Documents **0**
- Network frozen at **51** / **0** fail

| | Plot #789 (30 min) | Walkthru 60.3 min (`611fe5b0` live JS `app-BvuSBtDw.js`) |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**) | 8.32 → 9.41 MB, then **flat** |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 957 → 964 → **958** (**0 / min**) |
| Listeners | 1,095 → **21,925** | 811 → 812 → **811** |
| Documents | 2 → 8 | 12 → 12 |

Not Plot’s leftover-DOM leak. #767 stays the **mount** cost. Do **not** close. Do not file a leak. Session left alive.

Raw: `watch-257-poll.json`, `watch-257-heap.json`, `watch-257-heap.jsonl`
