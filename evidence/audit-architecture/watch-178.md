# Watch window 18 close (17:49 UTC)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **56 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,449 ms**
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data. Do not re-hand.

Leftover `walkthrough` latest listed watch-174 `57d9d4e1` **CANCELED** (`dpl_7TXaZPkvEePRdCN2451TpvfrBy4X`). Watch-175–177 evidence SHAs not listed yet. Last READY `956bcf95`. #763 stays open.

## Slice (watches 169–177)

| Cycle | Probe | Still |
| --- | --- | --- |
| 169 | Query | nodes **0.64 ms / 1,200**; media **2.05 ms / 3,600**; `max_rows` drops **200** |
| 170 | Realtime | **0** sockets idle Home/`/try`; **1** channel with Comments; no sleep/wake storm |
| 171 | Media | carousel originals / eager; Home lazy; cards 1280 / 300 KiB; 12 MP JPEG **2,573 KiB** vs 160×120 **5 KiB** |
| 172 | Fast 3G TTI | Home first control **5,449 ms**; `/try` **4,527**; Record **3,290** |
| 173 | Cost | **~$2.81/user/mo**, 96% STT; poll **78%** of Functions |
| 174 | Memory t8 | DOM **957 → 964** (0.88/min); heap **8.18 → 8.42 MB** |
| 175 | Leftover Vercel | still CANCELED on every `qa-evidence` push; `live: false` |
| 176 | Home search | still 100 RPC; 200-walk miss **2 / 4 ms**; unsigned 307 median **338 ms** |
| 177 | Poll + heap harvest | 15 `/ai-jobs` / min while active; `/try` idle **0**; heap **0 DOM/min** over 60.2 min |

Heap harvest (`walkthu-heap-174`) already on watch-177: **3,613 s** / **90** samples. t8 → last: heap **+8,960 B**, DOM **−6**. Not Plot #789. Sampler exited 0.

Window 19 starts immediately. First probe: Supabase query audit.

Raw: `watch-178-close.json`
