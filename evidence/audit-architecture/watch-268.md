# Watch window 27 close (20:54 UTC)

`origin/master` **moved** this slice through `7ac3826c` (#1041) → `7a03a54a` (#1043) → `9aef86ac` (#1042) → `648fb23a` (#1046) → `22c24103` (#1037) → **`f930af27`** (#1038 KAL-925: Walkthru controls match Survey). Nightly READY of `f930af27` (`dpl_8jqjNfTmb2KqxNm6fvMw3shN4kgo`). Live Pages now `app-tod6Q-1O.js` (**597,154 B raw / 177,961 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. #1041–#1046 / #1037 / #1038 are not table fixes:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **275 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,176 ms** on `app-DR9LaSYY.js` (watch-262)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY; `f930af27` READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data. Do not re-hand.

Leftover `walkthrough` latest listed watch-266 `09221e23` **CANCELED** (`dpl_8Fv4R5yGy8KaazbLzob5v9CaGrtX`). Watch-267 `f816734d` not listed yet. Last READY `956bcf95`. #763 stays open.

## Slice (watches 259–267)

| Cycle | Probe | Still |
| --- | --- | --- |
| 259 | Query | nodes **0.64 ms / 1,200**; media **2.09 ms / 3,600**; `max_rows` drops **200** |
| 260 | Realtime | **0** sockets idle Home/`/try`; **1** channel with Comments; no sleep/wake storm |
| 261 | Media | carousel originals / eager; Home lazy; cards 1280 / 300 KiB; 12 MP JPEG **2,573 KiB** vs 160×120 **5 KiB** |
| 262 | Fast 3G TTI | Home first control **5,176 ms**; `/try` **4,520**; Record **3,245** (on `app-DR9LaSYY.js`) |
| 263 | Cost | **~$2.81/user/mo**, 96% STT; poll **78%** of Functions |
| 264 | Memory t8 | DOM **962 → 964** (0.25/min); heap **7.79 → 8.07 MB** |
| 265 | Leftover Vercel | still CANCELED on every `qa-evidence` push; `live: false` |
| 266 | Home search | still 100 RPC on `648fb23a`; 200-walk miss **2 / 5 ms**; unsigned 307 median **154 ms** |
| 267 | Poll + heap harvest | 15 `/ai-jobs` / min while active; `/try` idle **0**; heap **0 DOM/min** over 60.2 min |

Heap harvest (`walkthu-heap-264`) already on watch-267: **3,613 s** / **90** samples. t8 → last: heap **+8,960 B**, DOM **−6**. Not Plot #789. Sampler exited 0.

Window 28 starts immediately. First probe: Supabase query audit.

Raw: `watch-268-close.json`
