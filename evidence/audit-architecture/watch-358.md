# Watch window 36 close (00:03 UTC)

`origin/master` still **`e3d5943d`** (#1047 KAL-936: hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages still `app-BgyHRw60.js` (**601,077 B raw / 178,867 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. #1047 / #1051 are not table fixes:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **306 ms** this close, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,189 ms** on `app-BgyHRw60.js` (watch-352)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY; `b4180af8` READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data. Do not re-hand.

Leftover `walkthrough` latest listed watch-355 `fd662690` **CANCELED** (`dpl_4hfzKwdjeJ2rvaHxmZQju5pDF4vq`). Watch-356–357 not listed yet. Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys. #763 stays open.

## Slice (watches 349–357)

| Cycle | Probe | Still |
| --- | --- | --- |
| 349 | Query | nodes **0.68 ms / 1,200**; media **2.29 ms / 3,600**; `max_rows` drops **200** |
| 350 | Realtime | **0** sockets idle Home/`/try`; **1** channel with Comments; no sleep/wake storm |
| 351 | Media | carousel originals / eager; Home lazy; cards 1280 / 300 KiB; 12 MP JPEG **2,573 KiB** vs 160×120 **5 KiB** |
| 352 | Fast 3G TTI | Home first control **5,189 ms**; `/try` **4,537**; Record **3,297** (on `app-BgyHRw60.js`) |
| 353 | Cost | **~$2.81/user/mo** code path, 96% STT; public `gpt-6-luna` Standard **$0.05 / $0.25**; poll **78%** of Functions |
| 354 | Memory t8 | DOM **958 → 965** (0.875/min); heap **7.68 → 8.04 MB** |
| 355 | Leftover Vercel | still CANCELED on every `qa-evidence` push; latest listed watch-355 `fd662690`; `live: false` |
| 356 | Home search | still 100 RPC on `e3d5943d`; 200-walk miss **2 / 4 ms**; unsigned 307 median later **287 ms** |
| 357 | Poll + heap harvest | 15 `/ai-jobs` / min while active; `/try` idle **0**; heap **0 DOM/min** over 60.4 min |

Heap harvest (`walkthu-heap-354`) already on watch-357: **3,626 s** / **90** samples. t8 → last: heap **+8,936 B**, DOM **−6**. Not Plot #789. Sampler exited 0; session left alive.

Window 37 starts immediately. First probe: Supabase query audit. Cycle prompt TTI **5,189 ms** (watch-352).

Raw: `watch-358-close.json`
