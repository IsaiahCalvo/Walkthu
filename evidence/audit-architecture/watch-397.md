# Watch window 40 cycle 9 — transcription poll #769 + heap harvest

`origin/master` still **`7efa49e2`** (#1124 KAL-953 phone engine plan tools). Nightly latest listed READY of `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED**. Live Pages still `app-CezY70Fr.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,702 ms** on `app-CezY70Fr.js` (watch-392)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-396 `67f169f8` **CANCELED** (`dpl_9QFyprDxtetb7UDdXD4D9FAuLjTj`). Current master leftover `7efa49e2` **CANCELED**. Last READY `956bcf95`. #763 stays open.

## Transcription poll

`AI_JOB_POLL_INTERVAL_MS` still **4,000** on `origin/master` `7efa49e2`. **15 HTTP / min** while `transcriptionJob.presentation.isActive`. Not a websocket. Interval does **not** run on idle `/try`.

Unsigned `/api/walkthroughs/{id}/ai-jobs?surface=transcription&sourceTable=audio_recordings&sourceId=recording-1&limit=1`:

| | HTTP | TTFB |
| --- | ---: | --- |
| n=6 | **307 /auth** | first **278 ms**, later **40–419 ms**, median later **263 ms** |
| static `/` | 200 | first **49 ms**, later median **54 ms** |

Production `/try` idle **36.3 s**: **0** `/ai-jobs` (**28** other requests; same as watch-390). Heap `/try` net frozen at **65** through last sample.

A 10-minute transcribe is still **150** Function hits. Do **not** close #769.

## Heap harvest vs Plot #789

Same `/try` tab as watch-394 (`walkthu-heap-394`), live JS `app-CezY70Fr.js`. Tiny PDF + 100 replica pins + 100 JPEG photos. 8 min interact, then idle. Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`. Summary written at **3,629 s** (60.5 min, **90** samples). Sampler process exited 0; session left alive after the summary write.

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| PDF open | 1 | 6.99 MB | 757 | 676 | 12 | 63 |
| +100 pins/photos | 1 | 7.14 MB | 957 | 678 | 12 | 65 |
| PDF canvases | 1 | 8.59 MB | 981 | 850 | 12 | 65 |
| **t8** | 481 | 8.89 MB | **983** | **854** | 12 | 65 |
| **last** | **3629** | **8.90 MB** | **977** | **853** | 12 | **65** |

t8 → last (**52.5 min** idle):

- Heap **+13,200 B**
- DOM **−6** (**−0.11 / min**)
- Listeners **−1**
- Documents **0**
- Network frozen at **65** / **0** fail

| | Plot #789 (30 min) | Walkthru 60.5 min (`walkthu-heap-394`; live JS `app-CezY70Fr.js`) |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**) | 8.59 → 8.89 MB, then **flat** |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 981 → 983 → **977** (**0 / min**) |
| Listeners | 1,095 → **21,925** | 850 → 854 → **853** |
| Documents | 2 → 8 | 12 → 12 |

Not Plot’s leftover-DOM leak. #767 stays the **mount** cost. Do **not** close. Do not file a leak. Session left alive.

Raw: `watch-397-poll.json`, `watch-397-heap.json`, `watch-397-heap.jsonl`, `watch-397-unsigned.json`, `watch-397-try-idle.json`
