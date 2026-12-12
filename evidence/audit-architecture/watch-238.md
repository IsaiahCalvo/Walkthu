# Watch window 24 close (11:52 UTC)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **237 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,128 ms** (watch-232)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data. Do not re-hand.

Leftover `walkthrough` latest listed watch-234 `2db0c3e8` **CANCELED** (`dpl_Gd3UfCG4X7oGq9js5VTb9MNc96gt`). Watch-235–237 evidence SHAs not listed yet. Last READY `956bcf95`. #763 stays open.

## Slice (watches 229–237)

| Cycle | Probe | Still |
| --- | --- | --- |
| 229 | Query | nodes **0.64 ms / 1,200**; media **1.99 ms / 3,600**; `max_rows` drops **200** |
| 230 | Realtime | **0** sockets idle Home/`/try`; **1** channel with Comments; no sleep/wake storm |
| 231 | Media | carousel originals / eager; Home lazy; cards 1280 / 300 KiB; 12 MP JPEG **2,573 KiB** vs 160×120 **5 KiB** |
| 232 | Fast 3G TTI | Home first control **5,128 ms**; `/try` **4,509**; Record **3,231** (watch-222 5,158; same cluster) |
| 233 | Cost | **~$2.81/user/mo**, 96% STT; poll **78%** of Functions |
| 234 | Memory t8 | DOM **957 → 964** (0.88/min); heap **8.08 → 8.42 MB** |
| 235 | Leftover Vercel | still CANCELED on every `qa-evidence` push; `live: false` |
| 236 | Home search | still 100 RPC; 200-walk miss **2 / 4 ms**; unsigned 307 median **243 ms** |
| 237 | Poll + heap harvest | 15 `/ai-jobs` / min while active; `/try` idle **0**; heap **0 DOM/min** over 60.0 min |

Heap harvest (`walkthu-heap-234`) already on watch-237: **3,601 s** / **89** samples. t8 → last: heap **+9,008 B**, DOM **−6**. Not Plot #789. Sampler exited 0.

Window 25 starts immediately. First probe: Supabase query audit.

Raw: `watch-238-close.json`
