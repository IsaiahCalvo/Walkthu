# Watch window 13 close (02:46 UTC)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **307 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,196 ms**
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data. Do not re-hand.

Leftover `walkthrough` latest still watch-124 `32318b1c` **CANCELED** (`dpl_4yqC9dFiuL38S1VCXB4xDPqN6wFS`). Watch-125–127 evidence SHAs not listed yet. Last READY `956bcf95`. #763 stays open.

## Slice (watches 119–127)

| Cycle | Probe | Still |
| --- | --- | --- |
| 119 | Query | nodes **0.71 ms / 1,200**; media **1.85 ms / 3,600**; `max_rows` drops **200** |
| 120 | Realtime | **0** sockets idle Home/`/try`; **1** channel with Comments; no sleep/wake storm |
| 121 | Media | carousel originals / eager; Home lazy; cards 1280 / 300 KiB |
| 122 | Fast 3G TTI | Home first control **5,196 ms**; `/try` **4,522**; Record **3,237** |
| 123 | Cost | **~$2.81/user/mo**, 96% STT; poll **78%** of Functions |
| 124 | Memory t8 | DOM **957 → 964** (0.88/min); heap **7.97 → 8.42 MB** |
| 125 | Leftover Vercel | still CANCELED on every `qa-evidence` push; `live: false` |
| 126 | Home search | still 100 RPC; 200-walk miss **2 / 4 ms**; unsigned 307 median **274 ms** |
| 127 | Poll + heap harvest | 15 `/ai-jobs` / min while active; `/try` idle **0**; heap **0 DOM/min** over 60.1 min |

Heap harvest (`walkthu-heap-124`) already on watch-127: EXIT 0 at **3,607 s** / **89** samples. t8 → last: heap **+8,948 B**, DOM **−6**. Not Plot #789. Sessions left alive.

Window 14 starts immediately. First probe: Supabase query audit.

Raw: `watch-128-close.json`
