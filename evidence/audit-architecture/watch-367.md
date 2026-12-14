# Watch window 37 cycle 9 — transcription poll #769 + 60-min heap harvest

`origin/master` still **`e3d5943d`** (#1047 hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages still `app-BgyHRw60.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. #1047 / #1051 are not a poll or preload fix:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **406 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,160 ms** on `app-BgyHRw60.js` (watch-362)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed still watch-364 `a88bf5ce` **CANCELED** (`dpl_DWbyjqutvdp5HquzbLon3vcMQ2Qc`). Watch-365 `ba6e6fce` / watch-366 `47d240d0` not listed yet. Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys. #763 stays open.

## Transcription poll

`AI_JOB_POLL_INTERVAL_MS` still **4,000** on `e3d5943d`. **15 HTTP / min** while `transcriptionJob.presentation.isActive`. Not a websocket. Interval does **not** run on idle `/try` (no recording / no active job).

Unsigned `/api/walkthroughs/{id}/ai-jobs?surface=transcription&sourceTable=audio_recordings&sourceId=recording-1&limit=1`:

| | HTTP | TTFB |
| --- | ---: | --- |
| n=6 | **307 /auth** | first **288 ms**, later **47–363 ms**, median **300 ms** |
| static `/` | 200 | first **77 ms**, later 54–103 ms, median **73 ms** |

Production `/try` idle **36.2 s**: **0** `/ai-jobs` (22 other requests). Heap `/try` net frozen at **50** over **60.5 min** (no poll there either).

A 10-minute transcribe is still **150** Function hits. Stop this poll before CF $ (it is **78%** of Function count at 10 DAU with jobs). Do **not** close #769.

## 60-min heap harvest vs Plot #789

Same `/try` tab as watch-364 (`walkthu-heap-364`). Tiny PDF + 100 replica pins + 100 JPEG photos. 8 min interact, then idle. Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`. Summary written at **3,628 s** (60.5 min, **90** samples). Sampler process exited 0; session left alive after the summary write.

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| PDF open | 1 | 6.54 MB | 743 | 641 | 13 | 48 |
| +100 pins/photos | 1 | 6.69 MB | 939 | 641 | 12 | 49 |
| PDF canvases | 1 | 7.94 MB | 958 | 811 | 12 | 50 |
| **t8** | 481 | 8.05 MB | **965** | **812** | 12 | 50 |
| **last** | **3628** | **8.06 MB** | **959** | **811** | 12 | **50** |

t8 → last (**52.5 min** idle):

- Heap **+13,060 B**
- DOM **−6** (**−0.11 / min**)
- Listeners **−1**
- Documents **0**
- Network frozen at **50** / **0** fail

| | Plot #789 (30 min) | Walkthru 60.5 min (`walkthu-heap-364`; live JS `app-BgyHRw60.js`) |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**) | 7.94 → 8.05 MB, then **flat** |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 958 → 965 → **959** (**0 / min**) |
| Listeners | 1,095 → **21,925** | 811 → 812 → **811** |
| Documents | 2 → 8 | 12 → 12 |

Not Plot’s leftover-DOM leak. #767 stays the **mount** cost. Do **not** close. Do not file a leak. Session left alive.

Raw: `watch-367-poll.json`, `watch-367-heap.json`, `watch-367-heap.jsonl`, `watch-367-unsigned.json`
