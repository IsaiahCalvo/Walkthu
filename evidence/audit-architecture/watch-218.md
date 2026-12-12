# Watch window 22 close (05:51 UTC)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **248 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,184 ms** (watch-212)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data. Do not re-hand.

Leftover `walkthrough` latest listed watch-214 `c262f79e` **CANCELED** (`dpl_9w5wt6ZjBv2tBKay6KtzkFpBxCx7`). Watch-215–217 evidence SHAs not listed yet. Last READY `956bcf95`. #763 stays open.

## Slice (watches 209–217)

| Cycle | Probe | Still |
| --- | --- | --- |
| 209 | Query | nodes **0.64 ms / 1,200**; media **1.98 ms / 3,600**; `max_rows` drops **200** |
| 210 | Realtime | **0** sockets idle Home/`/try`; **1** channel with Comments; no sleep/wake storm |
| 211 | Media | carousel originals / eager; Home lazy; cards 1280 / 300 KiB; 12 MP JPEG **2,573 KiB** vs 160×120 **5 KiB** |
| 212 | Fast 3G TTI | Home first control **5,184 ms**; `/try` **4,532**; Record **3,235** (watch-202 5,191; same cluster) |
| 213 | Cost | **~$2.81/user/mo**, 96% STT; poll **78%** of Functions |
| 214 | Memory t8 | DOM **962 → 964** (0.25/min); heap **7.81 → 8.03 MB** |
| 215 | Leftover Vercel | still CANCELED on every `qa-evidence` push; `live: false` |
| 216 | Home search | still 100 RPC; 200-walk miss **2 / 5 ms**; unsigned 307 median **269 ms** |
| 217 | Poll + heap harvest | 15 `/ai-jobs` / min while active; `/try` idle **0**; heap **0 DOM/min** over 60.4 min |

Heap harvest (`walkthu-heap-214`) already on watch-217: **3,626 s** / **90** samples. t8 → last: heap **+13,016 B**, DOM **−6**. Not Plot #789. Sampler exited 0.

Window 23 starts immediately. First probe: Supabase query audit.

Raw: `watch-218-close.json`
