# Watch window 20 close (23:50 UTC)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **275 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,139 ms** (watch-192 **5,150 ms**, same cluster)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data. Do not re-hand.

Leftover `walkthrough` latest listed watch-194 `3dde7702` **CANCELED** (`dpl_EWWq6VZWL8dr4DGijy42aijjuZxH`). Watch-195–197 evidence SHAs not listed yet. Last READY `956bcf95`. #763 stays open.

## Slice (watches 189–197)

| Cycle | Probe | Still |
| --- | --- | --- |
| 189 | Query | nodes **0.64 ms / 1,200**; media **1.99 ms / 3,600**; `max_rows` drops **200** |
| 190 | Realtime | **0** sockets idle Home/`/try`; **1** channel with Comments; no sleep/wake storm |
| 191 | Media | carousel originals / eager; Home lazy; cards 1280 / 300 KiB; 12 MP JPEG **2,573 KiB** vs 160×120 **5 KiB** |
| 192 | Fast 3G TTI | Home first control **5,150 ms**; `/try` **4,515**; Record **3,251** (watch-182 5,139; same cluster) |
| 193 | Cost | **~$2.81/user/mo**, 96% STT; poll **78%** of Functions |
| 194 | Memory t8 | DOM **958 → 964** (0.75/min); heap **8.37 → 9.40 MB** |
| 195 | Leftover Vercel | still CANCELED on every `qa-evidence` push; `live: false` |
| 196 | Home search | still 100 RPC; 200-walk miss **2 / 4 ms**; unsigned 307 median **346 ms** |
| 197 | Poll + heap harvest | 15 `/ai-jobs` / min while active; `/try` idle **0**; heap **0 DOM/min** over 60.5 min |

Heap harvest (`walkthu-heap-194`) already on watch-197: **3,630 s** / **90** samples. t8 → last: heap **+8,960 B**, DOM **−6**. Not Plot #789. Sampler exited 0.

Window 21 starts immediately. First probe: Supabase query audit.

Raw: `watch-198-close.json`
