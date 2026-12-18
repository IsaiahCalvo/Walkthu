# Watch window 44 close (23:31 UTC 2026-12-18)

3-hour close on time. Recurring cycle and 3h timers unsubscribed on this close; window 45 starts immediately.

`origin/master` **`e3b9e553`** (#1129 KAL-953 Fit page). Live Pages **`app-CWmCmblv.js`** (**744,866 B raw / 226,042 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. Nightly latest listed READY **`b4ce9f30`** (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED** ignored-build-step. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Live app JS is still the larger chunk; Fast 3G TTI stays bundle-regressed vs `app-BgyHRw60.js`. Last TTI **5,685 ms** on `app-CvGg6GTN.js` (watch-432); live JS moved to `app-CWmCmblv.js` (**same raw / −8 B gzip9**) without a remeasure this window after cycle 4.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **326 ms** this close, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; app **727 / 221 KiB** on `app-CWmCmblv.js`. Fast 3G first control last **5,685 ms** on `app-CvGg6GTN.js` (watch-432; **+9 ms** vs watch-422 **5,676**; **+504 ms** vs **5,181 ms** on `app-BgyHRw60.js`)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (current master Nightly CANCELED; last READY `b4ce9f30`; do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data. Do not re-hand.

Leftover `walkthrough` (`live: false`) latest listed watch-437 `5d199efc` **CANCELED** (`dpl_AL8RhuTYAHeJkHvWKBS42SJHbNCw`). Current master `e3b9e553` leftover **CANCELED** (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`). Last READY `956bcf95`. #763 stays open.

## Slice (watches 429–437)

| Cycle | Probe | Still |
| --- | --- | --- |
| 429 | Query | nodes **0.66 ms / 1,200**; media **2.45 ms / 3,600**; `limit 1000` drops **200** |
| 430 | Realtime | **0** sockets idle Home/`/try`; **1** channel with Comments; no sleep/wake storm |
| 431 | Media | carousel originals / eager; Home lazy; cards 1280 / 300 KiB; 12 MP JPEG **2,573 KiB** vs 160×120 **5 KiB** |
| 432 | Fast 3G TTI | Home first control **5,685 ms** on `app-CvGg6GTN.js`; `/try` **5,003**; Record **3,571**; app transfer **225,485 B** |
| 433 | Cost | **~$2.81/user/mo** code path, almost all STT; public `gpt-6-luna` Standard **$0.05 / $0.25**; poll **78%** of Functions |
| 434 | Memory t8 | DOM **982 → 984** (0.25/min); heap **8.38 → 8.61 MB** |
| 435 | Leftover Vercel | still CANCELED; latest then watch-434 `bff57092`; `live: false`; `master: true` |
| 436 | Home search | still 100 RPC on `e3b9e553`; 200-walk miss **2 / 5 ms**; unsigned 307 median later **314 ms** |
| 437 | Poll + heap harvest | 15 `/ai-jobs` / min while active; `/try` idle **0**; heap **0 DOM/min** over **60.1 min** (**3,607 s** / **89** samples) |

Heap harvest (`walkthu-heap-434`) on watch-437: **3,607 s** / **89** samples. t8 → last: heap **+9,200 B**, DOM **−6**. Not Plot #789. Sampler exited 0 after the 60-min loop.

Window 45 starts immediately. First probe next tick: Supabase query audit on live `app-CWmCmblv.js` / `e3b9e553`.

Raw: `watch-438-close.json`
