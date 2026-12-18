# Watch window 39 close (delayed; 08:20 UTC 2026-12-18)

3-hour close timer fired 2026-12-14T09:06:27Z while the agent/VM was asleep. Recurring cycle kept delivering (295 ticks). Close processed on this 08:20 UTC 2026-12-18 wake together with delayed cycle 9 (watch-387).

`origin/master` **`7efa49e2`** (#1124 KAL-953). Live Pages **`app-CezY70Fr.js`** (**744,584 B raw / 225,873 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. Nightly latest listed READY **`b4ce9f30`** (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED** ignored-build-step. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. #1122–#1124 are Survey engine/parity, not table fixes. Live app JS **grew**.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **215 ms** this close, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; app **727 / 221 KiB** on `app-CezY70Fr.js`. Fast 3G first control last **5,181 ms** on old `app-BgyHRw60.js` (watch-382)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (current master Nightly CANCELED; last READY `b4ce9f30`; do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data. Do not re-hand.

Leftover `walkthrough` (`live: false`) latest listed `61e42ed9` **CANCELED** (`dpl_3aSth2Ps33ivc2HkAwjTkmLAauFh`). Current master `7efa49e2` leftover **CANCELED** (`dpl_8xWFNakGnEkGeSjGJJ3kNKHQeVby`). Last READY `956bcf95`. #763 stays open.

## Slice (watches 379–387)

| Cycle | Probe | Still |
| --- | --- | --- |
| 379 | Query | nodes **0.65 ms / 1,200**; media **1.90 ms / 3,600**; `limit 1000` drops **200** |
| 380 | Realtime | **0** sockets idle Home/`/try`; **1** channel with Comments; no sleep/wake storm |
| 381 | Media | carousel originals / eager; Home lazy; cards 1280 / 300 KiB; 12 MP JPEG **2,573 KiB** vs 160×120 **5 KiB** |
| 382 | Fast 3G TTI | Home first control **5,181 ms**; `/try` **4,560**; Record **3,259** (on `app-BgyHRw60.js`) |
| 383 | Cost | **~$2.81/user/mo** code path, 96% STT; public `gpt-6-luna` Standard **$0.05 / $0.25**; poll **78%** of Functions |
| 384 | Memory t8 | DOM **963 → 965** (0.25/min); heap **7.96 → 8.39 MB** |
| 385 | Leftover Vercel | still CANCELED; latest listed then watch-381 `4ab13f04`; `live: false` |
| 386 | Home search | still 100 RPC on `e3d5943d`; 200-walk miss **2 / 5 ms**; unsigned 307 median later **269 ms** |
| 387 | Poll + heap harvest | 15 `/ai-jobs` / min while active; `/try` idle **0**; heap **0 DOM/min** over **54.6 min** valid (truncated by VM sleep; last valid **3,276 s** / **87** samples) |

Heap harvest (`walkthu-heap-384`) on watch-387: last valid **3,276 s** / **87** samples. t8 → last valid: heap **+13,032 B**, DOM **−6**. Jump sample **346,781 s** discarded. Not Plot #789. Sampler exited 0; session left alive.

Window 40 starts immediately. First probe next tick: Supabase query audit on live `app-CezY70Fr.js` / `7efa49e2`. Remeasure Fast 3G TTI on the new app chunk.

Raw: `watch-388-close.json`
