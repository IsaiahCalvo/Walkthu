# Watch window 44 cycle 7 — leftover Vercel `walkthrough` (#763)

`origin/master` still **`70b23b53`** (#1128 KAL-957). Nightly latest listed READY of `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED** (`dpl_5F14thJDCVepJMQZvEUb7ujP7be4`). Live Pages still `app-CvGg6GTN.js` (**744,866 B / 226,050 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. Fast 3G first control last **5,685 ms** (watch-432). `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,685 ms** on `app-CvGg6GTN.js` (watch-432)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-434`) still running at **1,142 s**: heap **8.62 MB**, DOM **978**, listeners **853**, documents **12**, net **64**. Flat vs idle-511s (same **8,622,356 B** / 978). t8→this peek heap **+9,200 B**, DOM **−6**. Harvest ~23:21 UTC.

## Leftover project `walkthrough`

Repo `vercel.json` still:

```json
"git": { "deploymentEnabled": { "**": false, "master": true } }
```

`master: true` still lets Git enqueue a production deploy; Ignore Build then **CANCELED**. Latest leftover deploy `dpl_HYZjGrVCAeVtQvEkB58CTXU5LEEG` (`errorLink` ignored-build-step, watch-434 `bff57092`). Project `live: false`. Dashboard git integration still creates records for **non-master** `qa-evidence` pushes too.

Current `origin/master` `70b23b53` leftover: **1** CANCELED production (`dpl_6UkrxjFRm2WqhW3Wb7SPBdwBCfJu`, ignored-build-step).

| SHA | Branch | State | Deployment |
| --- | --- | --- | --- |
| `bff57092` | qa-evidence (watch-434) | **CANCELED** | `dpl_HYZjGrVCAeVtQvEkB58CTXU5LEEG` (latest) |
| `18677535` | qa-evidence (watch-433) | **CANCELED** | `dpl_Dwx3iHfLQphmYr3u5becvgGBu19R` |
| `a658e249` | qa-evidence (watch-432) | **CANCELED** | `dpl_HmYG6iKoZ6htQ4QTgVUibiHVgEp1` |
| `2a6d2d28` | qa-evidence (watch-431) | **CANCELED** | `dpl_Fq882k4qMbnfZAdTQkVTYMR14uVt` |
| `70b23b53` | master | **CANCELED** | `dpl_6UkrxjFRm2WqhW3Wb7SPBdwBCfJu` (current master leftover) |
| `956bcf95` | master | last **READY** | `dpl_9HR2R9jGftck1px9YR9BVKFhgRQe` |

Last READY is still **`956bcf95`** (old Walkthru-on-Vercel). Do **not** close #763.

## Nightly `walkthu-nightly`

- Latest READY: master `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`)
- Current master `70b23b53` Nightly **CANCELED** (`dpl_5F14thJDCVepJMQZvEUb7ujP7be4`)
- `qa-evidence` still **BLOCKED** (latest listed BLOCKED `3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). #817 stays closed.

Raw: `watch-435-vercel.json`
