# Watch window 46 cycle 9 — transcription poll #769 + heap harvest

`origin/master` still **`e3b9e553`** (#1129 KAL-953 Fit page). Nightly latest listed READY of `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED** (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still **`app-CWmCmblv.js`** (**744,866 B / 226,042 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. Fast 3G first control last **5,793 ms** (watch-452). `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,793 ms** on `app-CWmCmblv.js` (watch-452)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-456 `c8016861` **CANCELED** (`dpl_HboYpooYnmk3H6RX6KWZswdhqwex`). Current master leftover `e3b9e553` **CANCELED** production (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`). Last READY `956bcf95`. `vercel.json` still `master: true`. #763 stays open.

## Transcription poll

`AI_JOB_POLL_INTERVAL_MS` still **4,000** on `origin/master` `e3b9e553`. **15 HTTP / min** while `transcriptionJob.presentation.isActive`. Not a websocket. Interval does **not** run on idle `/try`.

Unsigned `/api/walkthroughs/{id}/ai-jobs?surface=transcription&sourceTable=audio_recordings&sourceId=recording-1&limit=1`:

| | HTTP | TTFB |
| --- | ---: | --- |
| n=6 | **307 /auth** | first **254 ms**, later **222–345 ms**, median later **281 ms** |
| static `/` | 200 | first **61 ms**, later median **50 ms** |

Production `/try` idle **36.2 s**: **0** `/ai-jobs` (**28** other requests; same as watch-447). Heap `/try` net frozen at **64** through last sample.

A 10-minute transcribe is still **150** Function hits. Do **not** close #769.

## Heap harvest vs Plot #789

Same `/try` tab as watch-454 (`walkthu-heap-454`), live JS `app-CWmCmblv.js`. Tiny PDF + 100 replica pins + 100 JPEG photos. 8 min interact, then idle. Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`. Summary written at **3,602 s** (60.0 min, **89** samples). Sampler process exited after the 60-min loop (`walkthu-heap-454` tmux session gone). Do not reuse this sampler.

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| PDF open | 1 | 6.98 MB | 757 | 678 | 12 | 62 |
| +100 pins/photos | 1 | 7.60 MB | 957 | 703 | 12 | 63 |
| PDF canvases | 1 | 8.61 MB | 978 | 853 | 12 | 64 |
| **t8** | 481 | 8.96 MB | **984** | **854** | 12 | 64 |
| **last** | **3602** | **8.97 MB** | **978** | **853** | 12 | **64** |

t8 → last (**52.0 min** idle):

- Heap **+9,220 B**
- DOM **−6** (**−0.12 / min**)
- Listeners **−1**
- Documents **0**
- Network frozen at **64** / **0** fail

| | Plot #789 (30 min) | Walkthru 60.0 min (`walkthu-heap-454`; live JS `app-CWmCmblv.js`) |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**) | 8.61 → 8.96 MB, then **flat** |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 978 → 984 → **978** (**0 / min**) |
| Listeners | 1,095 → **21,925** | 853 → 854 → **853** |
| Documents | 2 → 8 | 12 → 12 |

Not Plot’s leftover-DOM leak. #767 stays the **mount** cost. Do **not** close. Do not file a leak.

Raw: `watch-457-poll.json`, `watch-457-heap.json`, `watch-457-heap.jsonl`, `watch-457-unsigned.json`, `watch-457-try-idle.json`
