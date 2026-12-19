# Watch window 49 close (14:35 UTC 2026-12-19)

3-hour close on time. Recurring cycle unsubscribed on this close; 3h already delivered. Window 50 starts immediately.

`origin/master` still **`e3b9e553`** (#1129 KAL-953 Fit page). Live Pages **`app-CWmCmblv.js`** (**744,866 B raw / 226,042 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. Nightly latest listed READY **`b4ce9f30`** (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED** ignored-build-step. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Live app JS is still the larger chunk; Fast 3G TTI stays bundle-regressed vs `app-BgyHRw60.js`. Last TTI this window **5,688 ms** on `app-CWmCmblv.js` (watch-482; **−4 ms** vs watch-472 **5,692**; **+507 ms** vs **5,181 ms** on `app-BgyHRw60.js`).

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **295 ms** this close, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; app **727 / 221 KiB** on `app-CWmCmblv.js`. Fast 3G first control last **5,688 ms** on `app-CWmCmblv.js` (watch-482)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (current master Nightly CANCELED; last READY `b4ce9f30`; do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data. Do not re-hand.

Leftover `walkthrough` (`live: false`) latest listed watch-484 `612eee4f` **CANCELED** (`dpl_9eScexEQfhczjtcviZZ2YmmCSpF7`). Watch-485 `c036be0b` / 486 `78376cac` / 487 `3e49eb0f` leftover never listed. Current master `e3b9e553` leftover **CANCELED** (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`). Last READY `956bcf95`. `vercel.json` still `master: true`. #763 stays open.

## Slice (watches 479–487)

| Cycle | Probe | Still |
| --- | --- | --- |
| 479 | Query | nodes **0.67 ms / 1,200**; media **2.01 ms / 3,600**; `limit 1000` drops **200** |
| 480 | Realtime | **0** sockets idle Home/`/try`; **1** channel with Comments; no sleep/wake storm |
| 481 | Media | carousel originals / eager; Home lazy; cards 1280 / 300 KiB; 12 MP JPEG **2,573 KiB** vs 160×120 **5 KiB** |
| 482 | Fast 3G TTI | Home first control **5,688 ms** on `app-CWmCmblv.js`; `/try` **5,023**; Record **3,622**; app transfer **225,405 B** |
| 483 | Cost | **~$2.81/user/mo** code path, almost all STT; public `gpt-6-luna` Standard **$0.05 / $0.25**; poll **78%** of Functions |
| 484 | Memory t8 | DOM **982 → 984** (0.25/min); heap **8.47 → 8.93 MB** |
| 485 | Leftover Vercel | still CANCELED; latest listed watch-484 `612eee4f`; `live: false`; `master: true` |
| 486 | Home search | still 100 RPC on `e3b9e553`; 200-walk miss **2 / 4 ms**; unsigned 307 median later **294 ms** |
| 487 | Poll + heap harvest | 15 `/ai-jobs` / min while active; `/try` idle **0**; heap **0 DOM/min** over **60.3 min** (**3,619 s** / **90** samples) |

Heap harvest (`walkthu-heap-484`) on watch-487: **3,619 s** / **90** samples. t8 → last: heap **+13,280 B**, DOM **−6**. Not Plot #789. Do not reuse.

Window 50 starts immediately. First probe next tick: Supabase query audit on live `app-CWmCmblv.js` / `e3b9e553`. Do not reuse dead `walkthu-heap-484`. Next sampler `walkthu-heap-494`.

Raw: `watch-488-close.json`
