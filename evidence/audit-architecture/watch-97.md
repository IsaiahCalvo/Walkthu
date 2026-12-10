# Watch window 10 cycle 9 — transcription poll #769 + 60-min heap harvest

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **71 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,188 ms**
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest still watch-94 `5a46f804` **CANCELED** (`dpl_2Lh5jyDiZs5Nq5QsyT5TpAydRXZR`). Watch-95 `e8bfbe6d` and watch-96 `c38c162e` not listed yet. Last READY `956bcf95`. #763 stays open.

## Transcription poll

`AI_JOB_POLL_INTERVAL_MS` still **4,000**. **15 HTTP / min** while `transcriptionJob.presentation.isActive`. Not a websocket. `GET /api/walkthroughs/{id}/ai-jobs` is `requireUser` + `loadAiJobsForWalkthrough` (`AI_JOB_STATUS_SELECT`, `limit=1` on this URL). Interval does **not** run on idle `/try` (no recording / no active job). One `loadAiJobStatus` also fires on `recordingId` change.

Unsigned `/api/walkthroughs/{id}/ai-jobs?surface=transcription&sourceTable=audio_recordings&sourceId=recording-1&limit=1`:

| | HTTP | TTFB |
| --- | ---: | --- |
| n=6 | **307 /auth** | first **332 ms**, later **53–784 ms**, median **320 ms** |
| static `/` | 200 | median **42 ms** |

Production `/try` idle **36.3 s**: **0** `/ai-jobs` (22 other requests). Heap `/try` net frozen at **51** over **60.4 min** (no poll there either).

A 10-minute transcribe is still **150** Function hits. Stop this poll before CF $ (it is **78%** of Function count at 10 DAU with jobs). Do **not** close #769.

## 60-min heap harvest vs Plot #789

Same `/try` tab as watch-94 (`walkthu-heap-94`). Tiny PDF + 100 replica pins + 100 JPEG photos. 8 min interact, then idle. Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`. EXIT 0 at **3,621 s** (60.4 min, **90** samples). Idle CDP gaps 2073→2396 s and 3297→3591 s; metrics after each matched the plateau (same hang as watch-54/68/78).

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| PDF open | 1 | 6.43 MB | 736 | 638 | 12 | 48 |
| +100 pins/photos | 1 | 6.64 MB | 936 | 638 | 12 | 49 |
| PDF canvases | 1 | 7.99 MB | 957 | 815 | 12 | 51 |
| **t8** | 481 | 7.92 MB | **964** | **812** | 12 | 51 |
| **last** | **3621** | **7.93 MB** | **958** | **811** | 12 | **51** |

t8 → last (**52.3 min** idle):

- Heap **+8,956 B**
- DOM **−6** (**−0.11 / min**)
- Listeners **−1**
- Documents **0**
- Network frozen at **51** / **0** fail

| | Plot #789 (30 min) | Walkthru 60.4 min (`d16d60b2` live JS `29e3048e`) |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**) | 7.99 → 7.93 MB, then **flat** |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 957 → 964 → **958** (**0 / min**) |
| Listeners | 1,095 → **21,925** | 815 → 812 → **811** |
| Documents | 2 → 8 | 12 → 12 |

Not Plot’s leftover-DOM leak. #767 stays the **mount** cost. Do **not** close. Do not file a leak. Session left alive.

Raw: `watch-97-poll.json`, `watch-97-heap.json`, `watch-97-heap.jsonl`
