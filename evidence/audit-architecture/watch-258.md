# Watch window 26 close (17:53 UTC)

`origin/master` **moved twice** this slice: `d16d60b2` → `611fe5b0` (#1039 Home tabs, watch-256) → **`ddd6300d`** (#1040 README Kal Voe docs, this close). Nightly READY of `ddd6300d` (`dpl_4VEq18T1B67Dh7ZenJB1HU8xWAbG`). Live Pages still `app-BvuSBtDw.js` (no new Home chunks on #1040). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. #1039 / #1040 are not table fixes:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **276 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,175 ms** on previous `app-B0Zvs1pa.js` (watch-252)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY; `ddd6300d` READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data. Do not re-hand.

Leftover `walkthrough` latest listed watch-254 `1b204e24` **CANCELED** (`dpl_CrmmD7pUbB3Gpk3ZnYECXCXn6MzH`). Watch-255–257 evidence SHAs not listed yet. Last READY `956bcf95`. #763 stays open.

## Slice (watches 249–257)

| Cycle | Probe | Still |
| --- | --- | --- |
| 249 | Query | nodes **0.67 ms / 1,200**; media **2.18 ms / 3,600**; `max_rows` drops **200** |
| 250 | Realtime | **0** sockets idle Home/`/try`; **1** channel with Comments; no sleep/wake storm |
| 251 | Media | carousel originals / eager; Home lazy; cards 1280 / 300 KiB; 12 MP JPEG **2,573 KiB** vs 160×120 **5 KiB** |
| 252 | Fast 3G TTI | Home first control **5,175 ms**; `/try` **4,520**; Record **3,270** (on `app-B0Zvs1pa.js`) |
| 253 | Cost | **~$2.81/user/mo**, 96% STT; poll **78%** of Functions |
| 254 | Memory t8 | DOM **957 → 964** (0.87/min); heap **8.32 → 9.41 MB** |
| 255 | Leftover Vercel | still CANCELED on every `qa-evidence` push; `live: false` |
| 256 | Home search | still 100 RPC on `611fe5b0`; 200-walk miss **2 / 5 ms**; unsigned 307 median **56 ms** |
| 257 | Poll + heap harvest | 15 `/ai-jobs` / min while active; `/try` idle **0**; heap **0 DOM/min** over 60.3 min |

Heap harvest (`walkthu-heap-254`) already on watch-257: **3,617 s** / **89** samples. t8 → last: heap **+8,960 B**, DOM **−6**. Not Plot #789. Sampler exited 0.

Window 27 starts immediately. First probe: Supabase query audit.

Raw: `watch-258-close.json`
