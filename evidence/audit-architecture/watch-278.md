# Watch window 28 close (23:55 UTC)

`origin/master` **moved** this slice through `f930af27` (#1038) → `b4180af8` (#1051) → **`e3d5943d`** (#1047 KAL-936: hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages `app-BgyHRw60.js` (**601,077 B raw / 178,867 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. #1038 / #1051 / #1047 are not table fixes:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **245 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,266 ms** on `app-tod6Q-1O.js` (watch-272)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY; `b4180af8` READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data. Do not re-hand.

Leftover `walkthrough` latest listed watch-274 `704c8f79` **CANCELED** (`dpl_2aeV9mjruKrsr9uGdmpAFZwQdfmX`). Watch-275–277 not listed yet. Last READY `956bcf95`. #763 stays open.

## Slice (watches 269–277)

| Cycle | Probe | Still |
| --- | --- | --- |
| 269 | Query | nodes **0.71 ms / 1,200**; media **1.95 ms / 3,600**; `max_rows` drops **200** |
| 270 | Realtime | **0** sockets idle Home/`/try`; **1** channel with Comments; no sleep/wake storm |
| 271 | Media | carousel originals / eager; Home lazy; cards 1280 / 300 KiB; 12 MP JPEG **2,573 KiB** vs 160×120 **5 KiB** |
| 272 | Fast 3G TTI | Home first control **5,266 ms**; `/try` **4,556**; Record **3,252** (on `app-tod6Q-1O.js`) |
| 273 | Cost | **~$2.81/user/mo**, 96% STT; poll **78%** of Functions |
| 274 | Memory t8 | DOM **958 → 965** (0.88/min); heap **8.28 → 9.42 MB** |
| 275 | Leftover Vercel | still CANCELED on every `qa-evidence` push; `live: false` |
| 276 | Home search | still 100 RPC on `e3d5943d`; 200-walk miss **2 / 5 ms**; unsigned 307 median **300 ms** |
| 277 | Poll + heap harvest | 15 `/ai-jobs` / min while active; `/try` idle **0**; heap **0 DOM/min** over 60.1 min |

Heap harvest (`walkthu-heap-274`) already on watch-277: **3,609 s** / **89** samples. t8 → last: heap **+8,940 B**, DOM **−6**. Not Plot #789. Sampler exited 0.

Window 29 starts immediately. First probe: Supabase query audit.

Raw: `watch-278-close.json`
