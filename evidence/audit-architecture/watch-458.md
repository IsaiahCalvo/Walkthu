# Watch window 46 close (05:32 UTC 2026-12-19)

3-hour close on time. Recurring cycle and 3h timers unsubscribed on this close; window 47 starts immediately.

`origin/master` still **`e3b9e553`** (#1129 KAL-953 Fit page). Live Pages **`app-CWmCmblv.js`** (**744,866 B raw / 226,042 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. Nightly latest listed READY **`b4ce9f30`** (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED** ignored-build-step. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Live app JS is still the larger chunk; Fast 3G TTI stays bundle-regressed vs `app-BgyHRw60.js`. Last TTI this window **5,793 ms** on `app-CWmCmblv.js` (watch-452; **+25 ms** vs watch-442 **5,768**; **+612 ms** vs **5,181 ms** on `app-BgyHRw60.js`).

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **253 ms** this close, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; app **727 / 221 KiB** on `app-CWmCmblv.js`. Fast 3G first control last **5,793 ms** on `app-CWmCmblv.js` (watch-452)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (current master Nightly CANCELED; last READY `b4ce9f30`; do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data. Do not re-hand.

Leftover `walkthrough` (`live: false`) latest listed watch-457 `44f90ed8` **CANCELED** (`dpl_8gXCZKaUb6nwHLkC5bvdEPyyKo94`). Current master `e3b9e553` leftover **CANCELED** (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`). Last READY `956bcf95`. `vercel.json` still `master: true`. #763 stays open.

## Slice (watches 449–457)

| Cycle | Probe | Still |
| --- | --- | --- |
| 449 | Query | nodes **0.65 ms / 1,200**; media **2.06 ms / 3,600**; `limit 1000` drops **200** |
| 450 | Realtime | **0** sockets idle Home/`/try`; **1** channel with Comments; no sleep/wake storm |
| 451 | Media | carousel originals / eager; Home lazy; cards 1280 / 300 KiB; 12 MP JPEG **2,573 KiB** vs 160×120 **5 KiB** |
| 452 | Fast 3G TTI | Home first control **5,793 ms** on `app-CWmCmblv.js`; `/try` **5,016**; Record **3,666**; app transfer **225,405 B** |
| 453 | Cost | **~$2.81/user/mo** code path, almost all STT; public `gpt-6-luna` Standard **$0.05 / $0.25**; poll **78%** of Functions |
| 454 | Memory t8 | DOM **978 → 984** (0.75/min); heap **8.61 → 8.96 MB** |
| 455 | Leftover Vercel | still CANCELED; latest then watch-454 `35bff71e`; `live: false`; `master: true` |
| 456 | Home search | still 100 RPC on `e3b9e553`; 200-walk miss **2 / 5 ms**; unsigned 307 median later **267 ms** |
| 457 | Poll + heap harvest | 15 `/ai-jobs` / min while active; `/try` idle **0**; heap **0 DOM/min** over **60.0 min** (**3,602 s** / **89** samples) |

Heap harvest (`walkthu-heap-454`) on watch-457: **3,602 s** / **89** samples. t8 → last: heap **+9,220 B**, DOM **−6**. Not Plot #789. Sampler session gone after the 60-min loop. Do not reuse.

Window 47 starts immediately. First probe next tick: Supabase query audit on live `app-CWmCmblv.js` / `e3b9e553`. Do not reuse dead `walkthu-heap-454`.

Raw: `watch-458-close.json`
