# Watch window 9 cycle 9 — transcription poll #769

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **369 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,203 ms**
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-84`) at **3,590 s** (59.8 min): heap **8.04 MB**, DOM **958**, listeners **811**, documents **12**, net **50**. Still flat vs t8 idle. Full harvest on window-9 close (~14:43 UTC).

Leftover `walkthrough` latest still watch-84 `336f17f6` **CANCELED**. Watch-85/86 evidence SHAs not listed yet. Last READY `956bcf95`. #763 stays open.

## Transcription poll

`AI_JOB_POLL_INTERVAL_MS` still **4,000**. **15 HTTP / min** while `transcriptionJob.presentation.isActive`. Not a websocket. `GET /api/walkthroughs/{id}/ai-jobs` is `requireUser` + `loadAiJobsForWalkthrough` (`AI_JOB_STATUS_SELECT`, `limit=1` on this URL). Interval does **not** run on idle `/try` (no recording / no active job). One `loadAiJobStatus` also fires on `recordingId` change.

Unsigned `/api/walkthroughs/{id}/ai-jobs?surface=transcription&sourceTable=audio_recordings&sourceId=recording-1&limit=1`:

| | HTTP | TTFB |
| --- | ---: | ---: |
| n=6 | **307 /auth** | first **84 ms**, later **60–522 ms**, median **325 ms** |
| static `/` | 200 | median **46 ms** |

Production `/try` idle **36.3 s**: **0** `/ai-jobs` (22 other requests). Heap `/try` net frozen at **50** over ~60 min (no poll there either).

A 10-minute transcribe is still **150** Function hits. Stop this poll before CF $ (it is **78%** of Function count at 10 DAU with jobs).

Do **not** close #769.

Raw: `watch-87-poll.json`
