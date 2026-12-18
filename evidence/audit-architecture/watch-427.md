# Watch window 43 cycle 9 — transcription poll #769 + heap harvest

`origin/master` still **`70b23b53`** (#1128 KAL-957 sign-in stall). Nightly latest listed READY of `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED**. Live Pages still `app-CvGg6GTN.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,676 ms** on `app-BxAHGJD4.js` (watch-422); live JS still `app-CvGg6GTN.js`
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-426 `5b70e4d5` **CANCELED** (`dpl_5yzqqV1DX6PkamNGruetDYsTLJxQ`). Current master leftover `70b23b53` **CANCELED**. Last READY `956bcf95`. #763 stays open.

## Transcription poll

`AI_JOB_POLL_INTERVAL_MS` still **4,000** on `origin/master` `70b23b53`. **15 HTTP / min** while `transcriptionJob.presentation.isActive`. Not a websocket. Interval does **not** run on idle `/try`.

Unsigned `/api/walkthroughs/{id}/ai-jobs?surface=transcription&sourceTable=audio_recordings&sourceId=recording-1&limit=1`:

| | HTTP | TTFB |
| --- | ---: | --- |
| n=6 | **307 /auth** | first **137 ms**, later **45–403 ms**, median later **326 ms** |
| static `/` | 200 | first **78 ms**, later median **74 ms** |

Production `/try` idle **36.3 s**: **0** `/ai-jobs` (**28** other requests; same as watch-417). Heap `/try` net frozen at **64** through last sample.

A 10-minute transcribe is still **150** Function hits. Do **not** close #769.

## Heap harvest vs Plot #789

Same `/try` tab as watch-424 (`walkthu-heap-424`), live JS `app-CvGg6GTN.js`. Tiny PDF + 100 replica pins + 100 JPEG photos. 8 min interact, then idle. Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`. Summary written at **3,627 s** (60.5 min, **89** samples). Sampler process exited 0 after the 60-min loop.

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| PDF open | 1 | 6.76 MB | 753 | 675 | 12 | 61 |
| +100 pins/photos | 1 | 6.98 MB | 953 | 675 | 12 | 62 |
| PDF canvases | 1 | 8.52 MB | 977 | 853 | 12 | 64 |
| **t8** | 481 | 8.46 MB | **984** | **854** | 12 | 64 |
| **last** | **3627** | **8.47 MB** | **978** | **853** | 12 | **64** |

t8 → last (**52.4 min** idle):

- Heap **+9,208 B**
- DOM **−6** (**−0.11 / min**)
- Listeners **−1**
- Documents **0**
- Network frozen at **64** / **0** fail

| | Plot #789 (30 min) | Walkthru 60.5 min (`walkthu-heap-424`; live JS `app-CvGg6GTN.js`) |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**) | 8.52 → 8.46 MB, then **flat** |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 977 → 984 → **978** (**0 / min**) |
| Listeners | 1,095 → **21,925** | 853 → 854 → **853** |
| Documents | 2 → 8 | 12 → 12 |

Not Plot’s leftover-DOM leak. #767 stays the **mount** cost. Do **not** close. Do not file a leak.

Raw: `watch-427-poll.json`, `watch-427-heap.json`, `watch-427-heap.jsonl`, `watch-427-unsigned.json`, `watch-427-try-idle.json`
