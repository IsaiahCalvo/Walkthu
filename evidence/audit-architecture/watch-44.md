# Watch window 5 catch-up — master `29e3048e` after a 2.5-day gap

Agent was frozen from ~2026-12-07 18:00 UTC to 2026-12-10 02:40 UTC. `origin/master` moved **`51516af5` → `29e3048e`** (~50 product commits). Nightly git deploys are **on** again.

## Nightly (#817) — close

Latest READY is **`master` `29e3048e`**, `target: production`. `qa-evidence` Nightly records are **BLOCKED**, not READY. `vercel.json` still `deploymentEnabled: master` only. That is the asked outcome (master Nightly, no evidence Vite builds).

## #853 — partial, do not close

`e68d95cb` (`#853 part`): Home `<img>` is now `loading="lazy"` / `decoding="async"`. `fetchPriority="high"` is gone. Cards still use `/api/floor-assets/:id/preview` (1280 px / 300 KiB) or the original raster. Byte saving is not done.

## Live Pages `walkthru-ey6.pages.dev` (no sign-in)

HTML **7,215 B** (was 2,650). App `app-B0Zvs1pa.js` **590,909 B** (was 515,135). Still modulepreloads **editor 494,148 B** and **pdfjs 420,381 B**, plus extra small chunks (`walkthrough-events`, `action-client`, `suite-apps`, `release-channel`). #761 is worse, not better.

| Path | HTTP | Bytes | Cache | TTFB |
| --- | ---: | ---: | --- | ---: |
| `/cmaps/Adobe-Japan1-0.bcmap` | 200 | 225 | **max-age=0** | **506 ms** |
| `/embedpdf/pdfium.wasm` | 200 | 4,626,775 | max-age=0 | 338 ms |
| `/manifest.webmanifest` | 200 | 473 | none | 413 ms |

#886 / #764 / #759 unchanged.

Raw: `watch-44.json`.
