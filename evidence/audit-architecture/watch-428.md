# Watch window 43 close (20:25 UTC 2026-12-18)

3-hour close on time. Recurring cycle and 3h timers unsubscribed on this close; window 44 starts immediately.

`origin/master` **`70b23b53`** (#1128 KAL-957). Live Pages **`app-CvGg6GTN.js`** (**744,866 B raw / 226,050 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. Nightly latest listed READY **`b4ce9f30`** (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED** ignored-build-step. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Live app JS is still the larger chunk; Fast 3G TTI stays bundle-regressed vs `app-BgyHRw60.js`. Last TTI **5,676 ms** on `app-BxAHGJD4.js` (watch-422); live JS moved to `app-CvGg6GTN.js` (**+282 B raw / +187 B gzip9**) without a remeasure this window.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **756 ms** this close, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; app **727 / 221 KiB** on `app-CvGg6GTN.js`. Fast 3G first control last **5,676 ms** on `app-BxAHGJD4.js` (watch-422; **−26 ms** vs watch-412 **5,702**; **+495 ms** vs **5,181 ms** on `app-BgyHRw60.js`)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (current master Nightly CANCELED; last READY `b4ce9f30`; do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data. Do not re-hand.

Leftover `walkthrough` (`live: false`) latest listed watch-427 `ab837c50` **CANCELED** (`dpl_DePKpxDZAgX5xQq3dTAtxa8iF3vq`). Current master `70b23b53` leftover **CANCELED** (`dpl_6UkrxjFRm2WqhW3Wb7SPBdwBCfJu`). Last READY `956bcf95`. #763 stays open.

## Slice (watches 419–427)

| Cycle | Probe | Still |
| --- | --- | --- |
| 419 | Query | nodes **0.64 ms / 1,200**; media **1.86 ms / 3,600**; `limit 1000` drops **200** |
| 420 | Realtime | **0** sockets idle Home/`/try`; **1** channel with Comments; no sleep/wake storm |
| 421 | Media | carousel originals / eager; Home lazy; cards 1280 / 300 KiB; 12 MP JPEG **2,573 KiB** vs 160×120 **5 KiB** |
| 422 | Fast 3G TTI | Home first control **5,676 ms** on `app-BxAHGJD4.js`; `/try` **5,021**; Record **3,603**; app transfer **225,240 B** |
| 423 | Cost | **~$2.81/user/mo** code path, almost all STT; public `gpt-6-luna` Standard **$0.05 / $0.25**; poll **78%** of Functions |
| 424 | Memory t8 | DOM **977 → 984** (0.88/min); heap **8.52 → 8.46 MB** |
| 425 | Leftover Vercel | still CANCELED; latest then watch-424 `27d04578`; `live: false`; `master: true` |
| 426 | Home search | still 100 RPC on `70b23b53`; 200-walk miss **2 / 4 ms**; unsigned 307 median later **369 ms** |
| 427 | Poll + heap harvest | 15 `/ai-jobs` / min while active; `/try` idle **0**; heap **0 DOM/min** over **60.5 min** (**3,627 s** / **89** samples) |

Heap harvest (`walkthu-heap-424`) on watch-427: **3,627 s** / **89** samples. t8 → last: heap **+9,208 B**, DOM **−6**. Not Plot #789. Sampler exited 0 after the 60-min loop.

Window 44 starts immediately. First probe next tick: Supabase query audit on live `app-CvGg6GTN.js` / `70b23b53`.

Raw: `watch-428-close.json`
