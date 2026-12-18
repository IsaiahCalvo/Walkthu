# Watch window 43 cycle 7 — leftover Vercel `walkthrough` (#763)

`origin/master` still **`70b23b53`** (#1128 KAL-957 sign-in stall). Nightly latest listed READY of `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED** (`dpl_5F14thJDCVepJMQZvEUb7ujP7be4`). Live Pages still `app-CvGg6GTN.js` (**744,866 B / 226,050 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB last **268 ms** (watch-424), no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,676 ms** on `app-BxAHGJD4.js` (watch-422); live JS still `app-CvGg6GTN.js`
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-424`) still running at **1,142 s**: heap **8.47 MB**, DOM **978**, listeners **853**, documents **12**, net **64**. Flat vs idle-511s (8.47 MB / 978). t8→this peek heap **+9,208 B**, DOM **−6**. Harvest ~20:21 UTC.

## Leftover project `walkthrough`

Repo `vercel.json` still:

```json
"git": { "deploymentEnabled": { "**": false, "master": true } }
```

`master: true` still lets Git enqueue a production deploy; Ignore Build then **CANCELED**. Latest leftover deploy `dpl_AV4YKVo3JA6EB97yuAzEkxLGruo2` (`errorLink` ignored-build-step, watch-424 `27d04578`). Project `live: false`. Dashboard git integration still creates records for **non-master** `qa-evidence` pushes too.

Current `origin/master` `70b23b53` leftover: **1** CANCELED production (`dpl_6UkrxjFRm2WqhW3Wb7SPBdwBCfJu`, ignored-build-step).

| SHA | Branch | State | Deployment |
| --- | --- | --- | --- |
| `70b23b53` | master | **CANCELED** | `dpl_6UkrxjFRm2WqhW3Wb7SPBdwBCfJu` (current master leftover) |
| `27d04578` | qa-evidence (watch-424) | **CANCELED** | `dpl_AV4YKVo3JA6EB97yuAzEkxLGruo2` (latest) |
| `d3f3148f` | qa-evidence (watch-423) | **CANCELED** | `dpl_EW824AMBqfvCybdxT3v7AuYxrTL3` |
| `4f218dc2` | qa-evidence (watch-422) | **CANCELED** | `dpl_E3HqeQYrwxKSy6VffWWwojZ8K3Ac` |
| `3e243111` | master | **CANCELED** | `dpl_GTwdQtVymNQRwVDW7DCLJdj7CrKE` |
| `545f2f25` | nightly | **CANCELED** | `dpl_8ePj89ixobFkPkaVHVa4r9DyDXMP` |
| `956bcf95` | master | last **READY** | `dpl_9HR2R9jGftck1px9YR9BVKFhgRQe` |

Last READY is still **`956bcf95`** (old Walkthru-on-Vercel). Do **not** close #763.

## Nightly `walkthu-nightly`

- Latest READY: master `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`)
- Current master `70b23b53` Nightly **CANCELED** (`dpl_5F14thJDCVepJMQZvEUb7ujP7be4`)
- `qa-evidence` still **BLOCKED** (latest listed BLOCKED `3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). #817 stays closed.

Raw: `watch-425-vercel.json`
