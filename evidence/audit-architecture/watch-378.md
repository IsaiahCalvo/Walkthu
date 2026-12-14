# Watch window 38 close (06:05 UTC)

`origin/master` still **`e3d5943d`** (#1047 KAL-936: hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages still `app-BgyHRw60.js` (**601,077 B raw / 178,867 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED** (latest listed `3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). No live sign-in. No product PR.

Nothing in #759–#891 to close. #1047 / #1051 are not table fixes:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **299 ms** this close, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,288 ms** on `app-BgyHRw60.js` (watch-372)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY; `b4180af8` READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data. Do not re-hand.

Leftover `walkthrough` (`live: false`) latest listed watch-372 `181c27f2` **CANCELED** (`dpl_AoAi6zo1ZS8Yd1tUvfoJ9417rRrs`). Watch-373–377 not listed yet. Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys. Master leftover still `d16d60b2` (`dpl_87pKu7EDDjSw2rfi9K3575BMZeuc`). #763 stays open.

## Slice (watches 369–377)

| Cycle | Probe | Still |
| --- | --- | --- |
| 369 | Query | nodes **0.67 ms / 1,200**; media **2.29 ms / 3,600**; `limit 1000` drops **200** |
| 370 | Realtime | **0** sockets idle Home/`/try`; **1** channel with Comments; no sleep/wake storm |
| 371 | Media | carousel originals / eager; Home lazy; cards 1280 / 300 KiB; 12 MP JPEG **2,573 KiB** vs 160×120 **5 KiB** |
| 372 | Fast 3G TTI | Home first control **5,288 ms**; `/try` **4,664**; Record **3,605** (on `app-BgyHRw60.js`) |
| 373 | Cost | **~$2.81/user/mo** code path, 96% STT; public `gpt-6-luna` Standard **$0.05 / $0.25**; poll **78%** of Functions |
| 374 | Memory t8 | DOM **963 → 965** (0.25/min); heap **7.96 → 8.40 MB** |
| 375 | Leftover Vercel | still CANCELED on every `qa-evidence` push; latest listed watch-372 `181c27f2`; `live: false` |
| 376 | Home search | still 100 RPC on `e3d5943d`; 200-walk miss **2 / 5 ms**; unsigned 307 median later **256 ms** |
| 377 | Poll + heap harvest | 15 `/ai-jobs` / min while active; `/try` idle **0**; heap **0 DOM/min** over 60.1 min |

Heap harvest (`walkthu-heap-374`) already on watch-377: **3,605 s** / **90** samples. t8 → last: heap **+13,032 B**, DOM **−6**. Not Plot #789. Sampler exited 0; session left alive.

Window 39 starts immediately. First probe: Supabase query audit. Cycle prompt TTI **5,288 ms** (watch-372).

Raw: `watch-378-close.json`
