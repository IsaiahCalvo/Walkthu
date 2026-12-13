# Watch window 33 close (14:58 UTC)

`origin/master` still **`e3d5943d`** (#1047 KAL-936: hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages still `app-BgyHRw60.js` (**601,077 B raw / 178,867 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. #1047 / #1051 are not table fixes:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **431 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,208 ms** on `app-BgyHRw60.js` (watch-322)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY; `b4180af8` READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data. Do not re-hand.

Leftover `walkthrough` latest listed watch-325 `176bce59` **CANCELED** (`dpl_vq9C3ohWHGrbLBoQ4rgVKqD3Mrb3`). Watch-326–327 not listed yet. Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys. #763 stays open.

## Slice (watches 319–327)

| Cycle | Probe | Still |
| --- | --- | --- |
| 319 | Query | nodes **0.64 ms / 1,200**; media **1.88 ms / 3,600**; `max_rows` drops **200** |
| 320 | Realtime | **0** sockets idle Home/`/try`; **1** channel with Comments; no sleep/wake storm |
| 321 | Media | carousel originals / eager; Home lazy; cards 1280 / 300 KiB; 12 MP JPEG **2,573 KiB** vs 160×120 **5 KiB** |
| 322 | Fast 3G TTI | Home first control **5,208 ms**; `/try` **4,583**; Record **3,240** (on `app-BgyHRw60.js`) |
| 323 | Cost | **~$2.81/user/mo** code path, 96% STT; public `gpt-6-luna` Standard **$0.05 / $0.25**; poll **78%** of Functions |
| 324 | Memory t8 | DOM **958 → 965** (0.875/min); heap **7.72 → 8.04 MB** |
| 325 | Leftover Vercel | still CANCELED on every `qa-evidence` push; `live: false` |
| 326 | Home search | still 100 RPC on `e3d5943d`; 200-walk miss **2 / 5 ms**; unsigned 307 median **273 ms** |
| 327 | Poll + heap harvest | 15 `/ai-jobs` / min while active; `/try` idle **0**; heap **0 DOM/min** over 60.0 min |

Heap harvest (`walkthu-heap-324`) already on watch-327: **3,602 s** / **88** samples. t8 → last: heap **+8,916 B**, DOM **−6**. Not Plot #789. Sampler exited 0; session left alive.

Window 34 starts immediately. First probe: Supabase query audit.

Raw: `watch-328-close.json`
