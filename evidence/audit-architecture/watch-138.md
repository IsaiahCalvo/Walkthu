# Watch window 14 close (05:46 UTC)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js` (`29e3048e` web JS). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **259 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,153 ms**
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data. Do not re-hand.

Leftover `walkthrough` latest still watch-135 `694c775c` **CANCELED** (`dpl_4XBFDSrqFFfhjeGBV3XsmU6cmSvo`). Watch-136 `d2ad3c4e` and watch-137 `5867d788` not listed yet. Last READY `956bcf95`. #763 stays open.

## Slice (watches 129–137)

| Cycle | Probe | Still |
| --- | --- | --- |
| 129 | Query | nodes **0.65 ms / 1,200**; media **1.91 ms / 3,600**; `max_rows` drops **200** |
| 130 | Realtime | **0** sockets idle Home/`/try`; **1** channel with Comments; no sleep/wake storm |
| 131 | Media | carousel originals / eager; Home lazy; cards 1280 / 300 KiB; 12 MP JPEG **2,573 KiB** vs 160×120 **5 KiB** |
| 132 | Fast 3G TTI | Home first control **5,153 ms**; `/try` **4,513**; Record **3,258** |
| 133 | Cost | **~$2.81/user/mo**, 96% STT; poll **78%** of Functions |
| 134 | Memory t8 | DOM **958 → 964** (0.75/min); heap **8.09 → 8.36 MB** |
| 135 | Leftover Vercel | still CANCELED on every `qa-evidence` push; `live: false` |
| 136 | Home search | still 100 RPC; 200-walk miss **2 / 4 ms**; unsigned 307 median **271 ms** |
| 137 | Poll + heap harvest | 15 `/ai-jobs` / min while active; `/try` idle **0**; heap **0 DOM/min** over 60.5 min |

Heap harvest (`walkthu-heap-134`) already on watch-137: **3,630 s** / **90** samples. t8 → last: heap **+20,252 B**, DOM **−6**. Not Plot #789. Session left alive.

Window 15 starts immediately. First probe: Supabase query audit.

Raw: `watch-138-close.json`
