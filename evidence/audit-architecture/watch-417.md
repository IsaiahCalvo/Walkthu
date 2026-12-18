# Watch window 42 cycle 9 — transcription poll #769 + heap harvest

`origin/master` still **`7efa49e2`** (#1124 KAL-953 phone engine plan tools). Nightly latest listed READY of `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED**. Live Pages still `app-CezY70Fr.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,702 ms** on `app-CezY70Fr.js` (watch-412)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-416 `d52c07e4` **CANCELED** (`dpl_BXvpp31YF1dqKMqwp1UkzJkwmWGE`). Current master leftover `7efa49e2` **CANCELED**. Last READY `956bcf95`. #763 stays open.

## Transcription poll

`AI_JOB_POLL_INTERVAL_MS` still **4,000** on `origin/master` `7efa49e2`. **15 HTTP / min** while `transcriptionJob.presentation.isActive`. Not a websocket. Interval does **not** run on idle `/try`.

Unsigned `/api/walkthroughs/{id}/ai-jobs?surface=transcription&sourceTable=audio_recordings&sourceId=recording-1&limit=1`:

| | HTTP | TTFB |
| --- | ---: | --- |
| n=6 | **307 /auth** | first **330 ms**, later **60–456 ms**, median later **338 ms** |
| static `/` | 200 | first **70 ms**, later median **77 ms** |

Production `/try` idle **36.2 s**: **0** `/ai-jobs` (**28** other requests; same as watch-407). Heap `/try` net frozen at **64** through last sample.

A 10-minute transcribe is still **150** Function hits. Do **not** close #769.

## Heap harvest vs Plot #789

Same `/try` tab as watch-414 (`walkthu-heap-414`), live JS `app-CezY70Fr.js`. Tiny PDF + 100 replica pins + 100 JPEG photos. 8 min interact, then idle. Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`. Summary written at **3,606 s** (60.1 min, **88** samples). Sampler process exited 0 after the 60-min loop.

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| PDF open | 1 | 6.99 MB | 757 | 676 | 12 | 62 |
| +100 pins/photos | 1 | 7.15 MB | 957 | 678 | 12 | 63 |
| PDF canvases | 1 | 8.49 MB | 976 | 853 | 12 | 64 |
| **t8** | 481 | 8.95 MB | **983** | **854** | 12 | 64 |
| **last** | **3606** | **8.96 MB** | **977** | **853** | 12 | **64** |

t8 → last (**52.1 min** idle):

- Heap **+9,172 B**
- DOM **−6** (**−0.12 / min**)
- Listeners **−1**
- Documents **0**
- Network frozen at **64** / **0** fail

| | Plot #789 (30 min) | Walkthru 60.1 min (`walkthu-heap-414`; live JS `app-CezY70Fr.js`) |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**) | 8.49 → 8.95 MB, then **flat** |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 976 → 983 → **977** (**0 / min**) |
| Listeners | 1,095 → **21,925** | 853 → 854 → **853** |
| Documents | 2 → 8 | 12 → 12 |

Not Plot’s leftover-DOM leak. #767 stays the **mount** cost. Do **not** close. Do not file a leak.

Raw: `watch-417-poll.json`, `watch-417-heap.json`, `watch-417-heap.jsonl`, `watch-417-unsigned.json`, `watch-417-try-idle.json`
