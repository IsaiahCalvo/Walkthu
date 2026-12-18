# Watch window 39 cycle 9 — transcription poll #769 + truncated heap harvest

Agent/VM slept from ~09:00 UTC 2026-12-14 through ~08:20 UTC 2026-12-18. Window 39 3h close already delivered 2026-12-14T09:06Z and was not processed. This is the delayed cycle 9; close follows as watch-388.

`origin/master` moved **`e3d5943d` → `7efa49e2`** (#1124 KAL-953 phone engine plan tools; 30 commits). Live Pages now **`app-CezY70Fr.js`** (**744,584 B raw / 225,873 B gzip9**; was `app-BgyHRw60.js` 601,077 / 178,867). Home still modulepreloads `vendor-editor-BYEsJdUD.js` (**494,148 / 153,253 gzip9**) + `vendor-pdfjs-BVtqzwb2.js` (**420,405 / 122,557 gzip9**; pdfjs hash changed). `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nightly latest listed READY is **`b4ce9f30`** (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`, KAL-940). Current master `7efa49e2` Nightly is **CANCELED** (`dpl_7RDRUmRDVqgzVBLwEmkvs5CLSFRM`, ignored-build-step). Do **not** reopen #817.

Nothing in #759–#891 to close. New JS is **larger**, so #761 is worse, not fixed:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **215 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; app now **727 / 221 KiB**. Fast 3G first control last **5,181 ms** on old `app-BgyHRw60.js` (watch-382); **not** remeasured on `app-CezY70Fr.js`
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed `61e42ed9` (claude/kal-953-expo-go-nightly) **CANCELED** (`dpl_3aSth2Ps33ivc2HkAwjTkmLAauFh`). Current master `7efa49e2` leftover **CANCELED** (`dpl_8xWFNakGnEkGeSjGJJ3kNKHQeVby`). Last READY `956bcf95`. `live: false`. #763 stays open.

## Transcription poll

`AI_JOB_POLL_INTERVAL_MS` still **4,000** on `origin/master` `7efa49e2`. **15 HTTP / min** while `transcriptionJob.presentation.isActive`. Not a websocket. Interval does **not** run on idle `/try`.

Unsigned `/api/walkthroughs/{id}/ai-jobs?surface=transcription&sourceTable=audio_recordings&sourceId=recording-1&limit=1`:

| | HTTP | TTFB |
| --- | ---: | --- |
| n=6 | **307 /auth** | first **51 ms**, later **38–270 ms**, median later **253 ms** |
| static `/` | 200 | first **49 ms**, later 46–56 ms, median **49 ms** |

Production `/try` idle **36.2 s**: **0** `/ai-jobs` (**28** other requests; was 22 on `app-BgyHRw60.js`). Heap `/try` net frozen at **51** through last valid sample.

A 10-minute transcribe is still **150** Function hits. Do **not** close #769.

## Heap harvest vs Plot #789 (truncated)

Same `/try` tab as watch-384 (`walkthu-heap-384`), started on live JS `app-BgyHRw60.js`. Tiny PDF + 100 replica pins + 100 JPEG photos. 8 min interact, then idle. Chrome `Performance.getMetrics` after `HeapProfiler.collectGarbage`.

Last **valid** sample **3,276 s** (54.6 min, **87** samples) at 2026-12-14T08:55:11Z. VM sleep then one wall-clock jump sample at **346,781 s** (2026-12-18T08:20:17Z); discarded. Sampler exited 0 after the jump; session left alive.

| Sample | s | JS heap | DOM nodes | listeners | documents | net |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| PDF open | 1 | 6.57 MB | 739 | 639 | 12 | 49 |
| +100 pins/photos | 1 | 6.73 MB | 939 | 641 | 12 | 50 |
| PDF canvases | 1 | 7.96 MB | 963 | 808 | 12 | 51 |
| **t8** | 481 | 8.39 MB | **965** | **812** | 12 | 51 |
| **last valid** | **3276** | **8.41 MB** | **959** | **811** | 12 | **51** |

t8 → last valid (**46.6 min** idle):

- Heap **+13,032 B**
- DOM **−6** (**−0.13 / min**)
- Listeners **−1**
- Documents **0**
- Network frozen at **51** / **0** fail

| | Plot #789 (30 min) | Walkthru 54.6 min valid (`walkthu-heap-384`; start JS `app-BgyHRw60.js`) |
| --- | ---: | ---: |
| JS heap | 174 → 214 MB (**+26 MB**) | 7.96 → 8.39 MB, then **flat** |
| DOM nodes | 13,283 → **493,263** (**+16k / min**) | 963 → 965 → **959** (**0 / min**) |
| Listeners | 1,095 → **21,925** | 808 → 812 → **811** |
| Documents | 2 → 8 | 12 → 12 |

Not Plot’s leftover-DOM leak. #767 stays the **mount** cost. Do **not** close. Do not file a leak. Session left alive.

Raw: `watch-387-poll.json`, `watch-387-heap.json`, `watch-387-heap.jsonl`, `watch-387-unsigned.json`, `watch-387-try-idle.json`
