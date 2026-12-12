# Watch window 28 cycle 4 — Cold start TTI (Fast 3G, 4× CPU)

`origin/master` still **`f930af27`** (#1038 controls match Survey). Nightly READY of that SHA (`dpl_8jqjNfTmb2KqxNm6fvMw3shN4kgo`). Live Pages still `app-tod6Q-1O.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function; Fast 3G transfer **536 B / 765 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; **1280 px / 300 KiB** remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Leftover `walkthrough` latest listed watch-271 `67eecd3f` **CANCELED** (`dpl_7ZmK5rFCADCsLXBr9gskjiACT993`). Last READY `956bcf95`. #763 stays open.

Throttle: Chrome Fast 3G (562.5 ms RTT, 188,744 B/s down, 86,400 B/s up) + 4× CPU. Viewport 412×823, deviceScaleFactor 2.625. Signed-in walk is not measured. `/try` is the no-account analog.

Lighthouse simulate was **not** re-run. Watch-48 TTI **1.56 s** is the HTML `boot-frame`, unused JS still **439 KiB**.

## Puppeteer CDP (real throttle)

| Step | This tick | Watch-262 | Watch-252 | Watch-242 | Watch-232 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Home first `button` / `a` / `input` (cache off) | **5,266 ms** | 5,176 | 5,175 | 5,119 | 5,128 |
| Home TTFB / `domInteractive` / `load` | 583 / 1,205 / 4,470 ms | 584 / 1,205 / 4,440 | 583 / 1,315 / 4,447 | 583 / 1,196 / 4,431 | 584 / 1,203 / 4,438 |
| `/try` `[data-testid=device-open]` **cache off** | **4,556 ms** | 4,520 | 4,520 | 4,541 | 4,509 |
| Tiny PDF → `[data-testid=recording-toggle]` | **3,252 ms** | 3,245 | 3,270 | 3,275 | 3,231 |
| Record toggle visible | yes | yes | yes | yes | yes |

Cold `/try` is **4.6 s**, same TipTap + PDF.js preload as Home. Home first-control **5,266 ms** is ~90 ms above the 5,119–5,191 cluster on the previous `app-DR9LaSYY.js`. The live app chunk is larger (`app-tod6Q-1O.js` Fast 3G transfer **177,510 B** vs watch-262 **175,460 B**). Still the same packing: editor + pdfjs on first paint.

Home Fast 3G transfers this tick (cache disabled):

| Chunk | Transfer | Encoded | Duration ms |
| --- | ---: | ---: | ---: |
| `app-tod6Q-1O.js` | 177,510 | 177,210 | 3,614 |
| `vendor-editor-BYEsJdUD.js` | 155,522 | 155,222 | 3,494 |
| `vendor-pdfjs-D1Jhe0SC.js` | 123,879 | 123,579 | 3,136 |
| `vendor-supabase-DzH-GSKa.js` | 55,446 | 55,146 | 2,047 |
| `app-b4uaVp5f.css` | 24,616 | 24,316 | 1,418 |
| `manifest.webmanifest` | 536 | 236 | 765 |

Do **not** close #761 or #759. No new issue.

Raw: `watch-272-tti.json`
