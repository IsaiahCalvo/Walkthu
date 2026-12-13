# Watch window 34 close (18:00 UTC)

`origin/master` still **`e3d5943d`** (#1047 KAL-936: hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages still `app-BgyHRw60.js` (**601,077 B raw / 178,867 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. #1047 / #1051 are not table fixes:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **270 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,247 ms** on `app-BgyHRw60.js` (watch-332)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY; `b4180af8` READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data. Do not re-hand.

Leftover `walkthrough` latest listed watch-334 `a6de1d61` **CANCELED** (`dpl_ANyp2dPLC76Rnkqm36vKjtfMi1Ge`). Watch-335–337 not listed yet. Last READY `956bcf95`. Current master `e3d5943d` has 0 leftover deploys. #763 stays open.

## Slice (watches 329–337)

| Cycle | Probe | Still |
| --- | --- | --- |
| 329 | Query | nodes **0.63 ms / 1,200**; media **2.53 ms / 3,600**; `max_rows` drops **200** |
| 330 | Realtime | **0** sockets idle Home/`/try`; **1** channel with Comments; no sleep/wake storm |
| 331 | Media | carousel originals / eager; Home lazy; cards 1280 / 300 KiB; 12 MP JPEG **2,573 KiB** vs 160×120 **5 KiB** |
| 332 | Fast 3G TTI | Home first control **5,247 ms**; `/try` **4,515**; Record **3,220** (on `app-BgyHRw60.js`) |
| 333 | Cost | **~$2.81/user/mo** code path, 96% STT; public `gpt-6-luna` Standard **$0.05 / $0.25**; poll **78%** of Functions |
| 334 | Memory t8 | DOM **958 → 965** (0.875/min); heap **7.68 → 8.04 MB** |
| 335 | Leftover Vercel | still CANCELED on every `qa-evidence` push; latest listed watch-334 `a6de1d61`; `live: false` |
| 336 | Home search | still 100 RPC on `e3d5943d`; 200-walk miss **2 / 6 ms**; unsigned 307 median later **391 ms** |
| 337 | Poll + heap harvest | 15 `/ai-jobs` / min while active; `/try` idle **0**; heap **0 DOM/min** over 60.2 min |

Heap harvest (`walkthu-heap-334`) already on watch-337: **3,612 s** / **89** samples. t8 → last: heap **+8,916 B**, DOM **−6**. Not Plot #789. Sampler exited 0; session left alive.

Window 35 starts immediately. First probe: Supabase query audit. Cycle prompt TTI **5,247 ms** (watch-332).

Raw: `watch-338-close.json`
