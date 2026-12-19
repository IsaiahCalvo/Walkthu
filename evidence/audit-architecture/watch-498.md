# Watch window 50 close (17:36 UTC 2026-12-19)

3-hour close on time. Recurring cycle unsubscribed on this close; 3h already delivered. Window 51 starts immediately.

`origin/master` still **`e3b9e553`** (#1129 KAL-953 Fit page). Live Pages **`app-CWmCmblv.js`** (**744,866 B raw / 226,042 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. Nightly latest listed READY **`b4ce9f30`** (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED** ignored-build-step. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Live app JS is still the larger chunk; Fast 3G TTI stays bundle-regressed vs `app-BgyHRw60.js`. Last TTI this window **5,701 ms** on `app-CWmCmblv.js` (watch-492; **+13 ms** vs watch-482 **5,688**; **+520 ms** vs **5,181 ms** on `app-BgyHRw60.js`).

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **248 ms** this close, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; app **727 / 221 KiB** on `app-CWmCmblv.js`. Fast 3G first control last **5,701 ms** on `app-CWmCmblv.js` (watch-492)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (current master Nightly CANCELED; last READY `b4ce9f30`; do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data. Do not re-hand.

Leftover `walkthrough` (`live: false`) latest listed watch-494 `bd62ba41` **CANCELED** (`dpl_Brw6z37d9KNzvd2G7wqc3jNZVdKd`). Watch-489 `00532602` / 490 `ea9ddaf3` / 495 `2418d7f5` / 496 `0423a4fe` leftover never listed. Current master `e3b9e553` leftover **CANCELED** (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`). Last READY `956bcf95`. `vercel.json` still `master: true`. #763 stays open.

## Slice (watches 489–497)

| Cycle | Probe | Still |
| --- | --- | --- |
| 489 | Query | nodes **0.69 ms / 1,200**; media **2.06 ms / 3,600**; `limit 1000` drops **200** |
| 490 | Realtime | **0** sockets idle Home/`/try`; **1** channel with Comments; no sleep/wake storm |
| 491 | Media | carousel originals / eager; Home lazy; cards 1280 / 300 KiB; 12 MP JPEG **2,573 KiB** vs 160×120 **5 KiB** |
| 492 | Fast 3G TTI | Home first control **5,701 ms** on `app-CWmCmblv.js`; `/try` **5,000**; Record **3,587**; app transfer **225,405 B** |
| 493 | Cost | **~$2.81/user/mo** code path, almost all STT; public `gpt-6-luna` Standard **$0.05 / $0.25**; poll **78%** of Functions |
| 494 | Memory t8 | DOM **977 → 984** (0.88/min); heap **8.57 → 8.98 MB** |
| 495 | Leftover Vercel | still CANCELED; latest listed watch-494 `bd62ba41`; `live: false`; `master: true` |
| 496 | Home search | still 100 RPC on `e3b9e553`; 200-walk miss **2 / 4 ms**; unsigned 307 median later **304 ms** |
| 497 | Poll + heap harvest | 15 `/ai-jobs` / min while active; `/try` idle **0**; heap **0 DOM/min** over **60.2 min** (**3,611 s** / **90** samples) |

Heap harvest (`walkthu-heap-494`) on watch-497: **3,611 s** / **90** samples. t8 → last: heap **+9,172 B**, DOM **−6**. Not Plot #789. Do not reuse.

Window 51 starts immediately. First probe next tick: Supabase query audit on live `app-CWmCmblv.js` / `e3b9e553`. Do not reuse dead `walkthu-heap-494`. Next sampler `walkthu-heap-504`.

Raw: `watch-498-close.json`
