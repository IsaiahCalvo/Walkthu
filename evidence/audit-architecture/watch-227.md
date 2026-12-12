# Watch window 23 cycle 9 — transcription poll #769 + 60-min heap harvest

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **249 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,158 ms**
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-224 `11de6da7` **CANCELED** (`dpl_HxQLjEQx83mzgmwdxZpKtj7MzPRY`). Watch-225 `f9bccb09` and watch-226 `a4d2b736` not listed yet. Last READY `956bcf95`. #763 stays open.

## Transcription poll

`AI_JOB_POLL_INTERVAL_MS` still **4,000**. **15 HTTP / min** while `transcriptionJob.presentation.isActive`. Not a websocket. `GET /api/walkthroughs/{id}/ai-jobs` is `requireUser` + `loadAiJobsForWalkthrough` (`AI_JOB_STATUS_SELECT`, `limit=1` on this URL). Interval does **not** run on idle `/try` (no recording / no active job). One `loadAiJobStatus` also fires on `recordingId` change.

Unsigned `/api/walkthroughs/{id}/ai-jobs?surface=transcription&sourceTable=audio_recordings&sourceId=recording-1&limit=1`:

| | HTTP | TTFB |
| --- | ---: | --- |
| n=6 | **307 /auth** | first **47 ms**, later **44–276 ms**, median **52 ms** |
| static `/` | 200 | (watch-226 median **36 ms**) |

Production `/try` idle **36.2 s**: **0** `/ai-jobs` (22 other requests). Heap `/try` net frozen at **51** over **60.3 min** (no poll there either).

A 10-minute transcribe is still **150** Function hits. Stop this poll before CF $ (it is **78%** of Function count at 10 DAU with jobs). Do **not** close #769.

## 60-min heap harvest vs Plot #789

Same `/try` tab as watch-224 (`walkthu-heap-224`). Tiny PDF + 100 replica pins + 100 JPEG photos. 8 min interact, then idle. Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`. Summary written at **3,615 s** (60.3 min, **90** samples). Sampler process exited 0; session left alive after the summary write.

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| PDF open | 1 | 6.56 MB | 738 | 639 | 12 | 49 |
| +100 pins/photos | 1 | 6.71 MB | 938 | 641 | 12 | 50 |
| PDF canvases | 1 | 8.02 MB | 962 | 808 | 12 | 51 |
| **t8** | 481 | 8.38 MB | **964** | **812** | 12 | 51 |
| **last** | **3615** | **8.39 MB** | **958** | **811** | 12 | **51** |

t8 → last (**52.2 min** idle):

- Heap **+13,056 B**
- DOM **−6** (**−0.11 / min**)
- Listeners **−1**
- Documents **0**
- Network frozen at **51** / **0** fail

| | Plot #789 (30 min) | Walkthru 60.3 min (`d16d60b2` live JS `29e3048e`) |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**) | 8.02 → 8.38 MB, then **flat** |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 962 → 964 → **958** (**0 / min**) |
| Listeners | 1,095 → **21,925** | 808 → 812 → **811** |
| Documents | 2 → 8 | 12 → 12 |

Not Plot’s leftover-DOM leak. #767 stays the **mount** cost. Do **not** close. Do not file a leak. Session left alive.

Raw: `watch-227-poll.json`, `watch-227-heap.json`, `watch-227-heap.jsonl`
