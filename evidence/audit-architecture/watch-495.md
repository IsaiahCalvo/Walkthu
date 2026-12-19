# Watch window 50 cycle 7 — leftover Vercel `walkthrough` (#763)

`origin/master` still **`e3b9e553`** (#1129 KAL-953 Fit page). Nightly latest listed READY of `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED** (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js` (**744,866 B / 226,042 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. Fast 3G first control last **5,701 ms** (watch-492). `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium still in the deploy
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest Function, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,701 ms** on `app-CWmCmblv.js` (watch-492)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): cmaps 404 no-store
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-494`) still running at **1,202 s**: heap **8.99 MB**, DOM **978**, listeners **853**, documents **12**, net **65**. Flat vs idle-511s (same **8,993,516 B** / 978). t8→this peek heap **+9,172 B**, DOM **−6**. Harvest ~17:20 UTC. Do not reuse dead `walkthu-heap-484`.

## Leftover project `walkthrough`

Repo `vercel.json` still:

```json
"git": { "deploymentEnabled": { "**": false, "master": true } }
```

`master: true` still lets Git enqueue a production deploy; Ignore Build then **CANCELED**. Latest leftover deploy `dpl_Brw6z37d9KNzvd2G7wqc3jNZVdKd` (`errorLink` ignored-build-step, watch-494 `bd62ba41`). Project `live: false`. Dashboard git integration still creates records for **non-master** `qa-evidence` pushes too.

Watch-489 `00532602` leftover never listed. Watch-490 `ea9ddaf3` leftover never listed.

Current `origin/master` `e3b9e553` leftover: **1** CANCELED production (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`, ignored-build-step).

| SHA | Branch | State | Deployment |
| --- | --- | --- | --- |
| `bd62ba41` | qa-evidence (watch-494) | **CANCELED** | `dpl_Brw6z37d9KNzvd2G7wqc3jNZVdKd` (latest) |
| `a13d6ad4` | qa-evidence (watch-493) | **CANCELED** | `dpl_BY13wVsD8s5B2hYRfpG71a462naV` |
| `16ca49f8` | qa-evidence (watch-492) | **CANCELED** | `dpl_FjAWxVvYMovseV7Yxb5Fh2tyyHDj` |
| `b645ff4f` | qa-evidence (watch-491) | **CANCELED** | `dpl_12SiWom7NGxiaT7ipkwcpJLsVsJj` |
| `fbd580cd` | qa-evidence (watch-488 close) | **CANCELED** | `dpl_6pRw7HzrPzyPVq2v5QimUAVo4TJf` |
| `e3b9e553` | master | **CANCELED** | `dpl_FMTym6tUq3kcfUu5Beibi6qamQma` (current master leftover) |
| `956bcf95` | master | last **READY** | `dpl_9HR2R9jGftck1px9YR9BVKFhgRQe` |

Last READY is still **`956bcf95`** (old Walkthru-on-Vercel). Do **not** close #763.

## Nightly `walkthu-nightly`

- Latest READY: master `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`)
- Current master `e3b9e553` Nightly **CANCELED** (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`)
- `qa-evidence` still **BLOCKED** (latest listed BLOCKED `3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). #817 stays closed.

Raw: `watch-495-vercel.json`, `watch-495-heap-peek.json`
