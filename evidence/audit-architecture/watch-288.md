# Watch window 29 close (02:55 UTC)

`origin/master` still **`e3d5943d`** (#1047 KAL-936: hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages still `app-BgyHRw60.js` (**601,077 B raw / 178,867 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. #1047 / #1051 are not table fixes:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **265 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,190 ms** on `app-BgyHRw60.js` (watch-282)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY; `b4180af8` READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data. Do not re-hand.

Leftover `walkthrough` latest listed watch-284 `565a928b` **CANCELED** (`dpl_BRAZxgNXQKUChc87qDm2s2G9ytAN`). Watch-285–287 not listed yet. Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys. #763 stays open.

## Slice (watches 279–287)

| Cycle | Probe | Still |
| --- | --- | --- |
| 279 | Query | nodes **0.67 ms / 1,200**; media **2.24 ms / 3,600**; `max_rows` drops **200** |
| 280 | Realtime | **0** sockets idle Home/`/try`; **1** channel with Comments; no sleep/wake storm |
| 281 | Media | carousel originals / eager; Home lazy; cards 1280 / 300 KiB; 12 MP JPEG **2,573 KiB** vs 160×120 **5 KiB** |
| 282 | Fast 3G TTI | Home first control **5,190 ms**; `/try` **4,542**; Record **3,243** (on `app-BgyHRw60.js`) |
| 283 | Cost | **~$2.81/user/mo**, 96% STT; poll **78%** of Functions |
| 284 | Memory t8 | DOM **958 → 965** (0.88/min); heap **7.98 → 8.40 MB** |
| 285 | Leftover Vercel | still CANCELED on every `qa-evidence` push; `live: false` |
| 286 | Home search | still 100 RPC on `e3d5943d`; 200-walk miss **2 / 5 ms**; unsigned 307 median **261 ms** |
| 287 | Poll + heap harvest | 15 `/ai-jobs` / min while active; `/try` idle **0**; heap **0 DOM/min** over 60.3 min |

Heap harvest (`walkthu-heap-284`) already on watch-287: **3,620 s** / **90** samples. t8 → last: heap **+13,820 B**, DOM **−6**. Not Plot #789. Sampler exited 0.

Window 30 starts immediately. First probe: Supabase query audit.

Raw: `watch-288-close.json`
