# Watch window 45 close (02:32 UTC 2026-12-19)

3-hour close on time. Recurring cycle and 3h timers unsubscribed on this close; window 46 starts immediately.

`origin/master` still **`e3b9e553`** (#1129 KAL-953 Fit page). Live Pages **`app-CWmCmblv.js`** (**744,866 B raw / 226,042 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. Nightly latest listed READY **`b4ce9f30`** (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED** ignored-build-step. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Live app JS is still the larger chunk; Fast 3G TTI stays bundle-regressed vs `app-BgyHRw60.js`. Last TTI this window **5,768 ms** on `app-CWmCmblv.js` (watch-442; **+83 ms** vs watch-432 **5,685**; **+587 ms** vs **5,181 ms** on `app-BgyHRw60.js`).

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **408 ms** this close, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; app **727 / 221 KiB** on `app-CWmCmblv.js`. Fast 3G first control last **5,768 ms** on `app-CWmCmblv.js` (watch-442)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (current master Nightly CANCELED; last READY `b4ce9f30`; do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data. Do not re-hand.

Leftover `walkthrough` (`live: false`) latest listed watch-447 `dc031b2c` **CANCELED** (`dpl_5pZZEc9NuR1pPweGKVxKqj2m279w`). Current master `e3b9e553` leftover **CANCELED** (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`). Last READY `956bcf95`. #763 stays open.

## Slice (watches 439–447)

| Cycle | Probe | Still |
| --- | --- | --- |
| 439 | Query | nodes **0.68 ms / 1,200**; media **2.16 ms / 3,600**; `limit 1000` drops **200** |
| 440 | Realtime | **0** sockets idle Home/`/try`; **1** channel with Comments; no sleep/wake storm |
| 441 | Media | carousel originals / eager; Home lazy; cards 1280 / 300 KiB; 12 MP JPEG **2,573 KiB** vs 160×120 **5 KiB** |
| 442 | Fast 3G TTI | Home first control **5,768 ms** on `app-CWmCmblv.js`; `/try` **5,021**; Record **3,605**; app transfer **225,480 B** |
| 443 | Cost | **~$2.81/user/mo** code path, almost all STT; public `gpt-6-luna` Standard **$0.05 / $0.25**; poll **78%** of Functions |
| 444 | Memory t8 | DOM **978 → 984** (0.75/min); heap **8.93 → 9.98 MB** |
| 445 | Leftover Vercel | still CANCELED; latest then watch-444 `b0f128e6`; `live: false`; `master: true` |
| 446 | Home search | still 100 RPC on `e3b9e553`; 200-walk miss **2 / 5 ms**; unsigned 307 median later **281 ms** |
| 447 | Poll + heap harvest | 15 `/ai-jobs` / min while active; `/try` idle **0**; heap **0 DOM/min** over **60.3 min** (**3,620 s** / **99** samples) |

Heap harvest (`walkthu-heap-444`) on watch-447: **3,620 s** / **99** samples. t8 → last: heap **+9,172 B**, DOM **−6**. Not Plot #789. Sampler exited 0 after the 60-min loop.

Window 46 starts immediately. First probe next tick: Supabase query audit on live `app-CWmCmblv.js` / `e3b9e553`. Do not reuse dead `walkthu-heap-444`.

Raw: `watch-448-close.json`
