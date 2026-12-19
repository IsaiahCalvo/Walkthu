# Watch window 47 cycle 7 — leftover Vercel `walkthrough` (#763)

`origin/master` still **`e3b9e553`** (#1129 KAL-953 Fit page). Nightly latest listed READY of `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED** (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js` (**744,866 B / 226,042 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. Fast 3G first control last **5,738 ms** (watch-462). `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium still in the deploy
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest Function, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,738 ms** on `app-CWmCmblv.js` (watch-462)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): cmaps 404 no-store
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-464`) still running at **1,142 s**: heap **8.99 MB**, DOM **978**, listeners **853**, documents **12**, net **64**. Flat vs idle-511s (same **8,985,824 B** / 978). t8→this peek heap **+9,192 B**, DOM **−6**. Harvest ~08:21 UTC.

## Leftover project `walkthrough`

Repo `vercel.json` still:

```json
"git": { "deploymentEnabled": { "**": false, "master": true } }
```

`master: true` still lets Git enqueue a production deploy; Ignore Build then **CANCELED**. Latest leftover deploy `dpl_AYvqer4mM8evFpQJAFMriH2joido` (`errorLink` ignored-build-step, watch-464 `12b4b847`). Project `live: false`. Dashboard git integration still creates records for **non-master** `qa-evidence` pushes too.

Watch-463 `163c29dd` leftover never listed. Watch-459 / watch-460 leftover still never listed.

Current `origin/master` `e3b9e553` leftover: **1** CANCELED production (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`, ignored-build-step).

| SHA | Branch | State | Deployment |
| --- | --- | --- | --- |
| `12b4b847` | qa-evidence (watch-464) | **CANCELED** | `dpl_AYvqer4mM8evFpQJAFMriH2joido` (latest) |
| `0c6cc8b7` | qa-evidence (watch-462) | **CANCELED** | `dpl_3DQymgn59he1a4VPid8VaB2aSm7i` |
| `00a47567` | qa-evidence (watch-461) | **CANCELED** | `dpl_DFA4qisCXMsqumkX8uKgyVbkSDFP` |
| `990a1d82` | qa-evidence (watch-458) | **CANCELED** | `dpl_ESf55uGvdfARSEzLhu73tRTUHHFf` |
| `44f90ed8` | qa-evidence (watch-457) | **CANCELED** | `dpl_8gXCZKaUb6nwHLkC5bvdEPyyKo94` |
| `e3b9e553` | master | **CANCELED** | `dpl_FMTym6tUq3kcfUu5Beibi6qamQma` (current master leftover) |
| `956bcf95` | master | last **READY** | `dpl_9HR2R9jGftck1px9YR9BVKFhgRQe` |

Last READY is still **`956bcf95`** (old Walkthru-on-Vercel). Do **not** close #763.

## Nightly `walkthu-nightly`

- Latest READY: master `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`)
- Current master `e3b9e553` Nightly **CANCELED** (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`)
- `qa-evidence` still **BLOCKED** (latest listed BLOCKED `3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). #817 stays closed.

Raw: `watch-465-vercel.json`, `watch-465-heap-peek.json`
