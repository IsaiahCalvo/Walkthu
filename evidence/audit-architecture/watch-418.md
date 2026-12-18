# Watch window 42 close (17:25 UTC 2026-12-18)

3-hour close on time. Recurring cycle and 3h timers unsubscribed on this close; window 43 starts immediately.

`origin/master` still **`7efa49e2`** (#1124 KAL-953). Live Pages still **`app-CezY70Fr.js`** (**744,584 B raw / 225,873 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. Nightly latest listed READY **`b4ce9f30`** (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED** ignored-build-step. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Live app JS is still the larger chunk; Fast 3G TTI stays bundle-regressed vs `app-BgyHRw60.js`.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **333 ms** this close, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; app **727 / 221 KiB** on `app-CezY70Fr.js`. Fast 3G first control **5,702 ms** (watch-412; **+521 ms** vs **5,181 ms** on `app-BgyHRw60.js`)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (current master Nightly CANCELED; last READY `b4ce9f30`; do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data. Do not re-hand.

Leftover `walkthrough` (`live: false`) latest listed watch-417 `9b46db21` **CANCELED** (`dpl_4CMS1oCFDa4LWrsD2wE1hFyq2iTb`). Current master `7efa49e2` leftover **CANCELED** (`dpl_8xWFNakGnEkGeSjGJJ3kNKHQeVby`). Last READY `956bcf95`. #763 stays open.

## Slice (watches 409–417)

| Cycle | Probe | Still |
| --- | --- | --- |
| 409 | Query | nodes **0.65 ms / 1,200**; media **2.28 ms / 3,600**; `limit 1000` drops **200** |
| 410 | Realtime | **0** sockets idle Home/`/try`; **1** channel with Comments; no sleep/wake storm |
| 411 | Media | carousel originals / eager; Home lazy; cards 1280 / 300 KiB; 12 MP JPEG **2,573 KiB** vs 160×120 **5 KiB** |
| 412 | Fast 3G TTI | Home first control **5,702 ms** on `app-CezY70Fr.js`; `/try` **5,028**; Record **3,599**; app transfer **225,190 B** |
| 413 | Cost | **~$2.81/user/mo** code path, almost all STT; public `gpt-6-luna` Standard **$0.05 / $0.25**; poll **78%** of Functions |
| 414 | Memory t8 | DOM **976 → 983** (0.88/min); heap **8.49 → 8.95 MB** |
| 415 | Leftover Vercel | still CANCELED; latest then watch-414 `efbfef92`; `live: false`; `master: true` |
| 416 | Home search | still 100 RPC on `7efa49e2`; 200-walk miss **2 / 5 ms**; unsigned 307 median later **332 ms** |
| 417 | Poll + heap harvest | 15 `/ai-jobs` / min while active; `/try` idle **0**; heap **0 DOM/min** over **60.1 min** (**3,606 s** / **88** samples) |

Heap harvest (`walkthu-heap-414`) on watch-417: **3,606 s** / **88** samples. t8 → last: heap **+9,172 B**, DOM **−6**. Not Plot #789. Sampler exited 0 after the 60-min loop.

Window 43 starts immediately. First probe next tick: Supabase query audit on live `app-CezY70Fr.js` / `7efa49e2`.

Raw: `watch-418-close.json`
