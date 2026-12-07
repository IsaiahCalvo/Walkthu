# Watch window 3, cycle 8 — PDF.js cmaps / CJK + Nightly git off

`origin/master` still `e2712a0f`. Nightly **0** deployments of that SHA. #811 still open (draft, 04:41). Nothing in #759–#839 to close.

## Nightly (#817)

`walkthu-nightly` (`prj_oQWeleANmFAdNwpzVYWFYNNuWXna`):

- `commandForIgnoringBuildStep`: none
- `previewDeploymentsDisabled`: **true**
- `gitProviderOptions.createDeployments`: **disabled**
- `gitProviderOptions.disableRepositoryDispatchEvents`: true
- production branch: `master`

No Nightly deploy after `75961e30` (`qa-evidence`, READY). Later evidence pushes (`100c901e` … `02961e7f`) have **0** Nightly records. That stops the 15 READY-per-morning spend. It is **not** “master only”: git deploys are off entirely, so `e2712a0f` also has no Nightly. The leftover preview URL still points at evidence.

Leftover `walkthrough` still `exit 0` / **CANCELED** on every `qa-evidence` push, including watch-27 (`dpl_7syMSySVGmkv9DkUbJm8v3vbXXBN`). #763 stays open.

## Cmaps / source maps

`pdfjs-dist` on disk: **168** `.bcmap` files, **1,165,667 B** (1,138 KiB). `standard_fonts`: **16** files, **780,306 B**. Production `dist/` copies **none**. `vite.config.ts` has `sourcemap: false`. `PDF_DOCUMENT_RANGE_OPTIONS` has no `cMapUrl` / `cMapPacked`.

Live `walkthru-ey6.pages.dev`:

| Path | HTTP | Bytes | Content-Type | Cache |
| --- | ---: | ---: | --- | --- |
| `/pdf.worker.min.mjs` | 200 | 1,046,214 | JS | `max-age=0` |
| `/pdf.worker.min.mjs.map` | 200 | 2,650 | **HTML** | `max-age=0` |
| `/assets/app-BQeNwd4v.js.map` | 200 | 2,650 | **HTML** | **1y immutable** (#835) |
| `/cmaps/Adobe-Japan1-0.bcmap` | 200 | 2,650 | **HTML** | `max-age=0` |
| `/cmaps/UniJIS-UTF16-H.bcmap` | 200 | 2,650 | **HTML** | `max-age=0` |
| `/standard_fonts/LiberationSans-Regular.ttf` | 200 | 2,650 | **HTML** | `max-age=0` |
| `/wasm/openjpeg.wasm` | 200 | 2,650 | **HTML** | `max-age=0` |

Local `/try` (preview `:4173`) with a 1,014 B KozMinPro / `90ms-RKSJ-H` CID PDF: page canvas mounts, **no cmap GETs**, console:

`Warning: loadFont - translateFont failed: "UnknownErrorException: Ensure that the `cMapUrl` and `cMapPacked` API parameters are provided."`

The sheet is a blank white page. Screenshot: `watch-28-cjk.png`.

Do not ship all 1.1 MiB of cmaps on Home. Copy `pdfjs-dist/cmaps` (or a Japan/GB/KS subset) under `public/cmaps/` and set `cMapUrl: "/cmaps/"`, `cMapPacked: true` on `getDocument` / `<Document options>`. Pair with #835 if `/assets/*.map` stays HTML.

Raw: `watch-28-cmaps.json`, `watch-28-cjk.json`.
