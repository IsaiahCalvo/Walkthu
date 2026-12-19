# Watch window 45 cycle 7 — leftover Vercel `walkthrough` (#763)

`origin/master` still **`e3b9e553`** (#1129 KAL-953 Fit page). Nightly latest listed READY of `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED** (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`). Live Pages still `app-CWmCmblv.js` (**744,866 B / 226,042 B gzip9**). Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. Fast 3G first control last **5,768 ms** (watch-442). `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): `/embedpdf/pdfium.wasm` **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,768 ms** on `app-CWmCmblv.js` (watch-442)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-444`) still running at **1,202 s**: heap **9.99 MB**, DOM **978**, listeners **853**, documents **12**, net **65**. Flat vs idle-511s (same **9,986,884 B** / 978). t8→this peek heap **+9,172 B**, DOM **−6**. Harvest ~02:21 UTC.

## Leftover project `walkthrough`

Repo `vercel.json` still:

```json
"git": { "deploymentEnabled": { "**": false, "master": true } }
```

`master: true` still lets Git enqueue a production deploy; Ignore Build then **CANCELED**. Latest leftover deploy `dpl_4EAPvWpsnnLstZSk15QhkpdrXTTo` (`errorLink` ignored-build-step, watch-444 `b0f128e6`). Project `live: false`. Dashboard git integration still creates records for **non-master** `qa-evidence` pushes too.

Current `origin/master` `e3b9e553` leftover: **1** CANCELED production (`dpl_FMTym6tUq3kcfUu5Beibi6qamQma`, ignored-build-step).

| SHA | Branch | State | Deployment |
| --- | --- | --- | --- |
| `b0f128e6` | qa-evidence (watch-444) | **CANCELED** | `dpl_4EAPvWpsnnLstZSk15QhkpdrXTTo` (latest) |
| `089bb456` | qa-evidence (watch-443) | **CANCELED** | `dpl_CsxrFYrwxi5rbbtPoX8XGfNxFhdE` |
| `fabdc8cc` | qa-evidence (watch-442) | **CANCELED** | `dpl_uKdCNqPga5dQseM1Nf6bCnUvsji4` |
| `50ab68c9` | qa-evidence (watch-441) | **CANCELED** | `dpl_B92yGr7wcMTn49x7bAc3pSBvdjzZ` |
| `8e82bd5e` | qa-evidence (watch-440) | **CANCELED** | `dpl_CRB7AVTi8WHWkGJJnYFbnT9Ptorj` |
| `e3b9e553` | master | **CANCELED** | `dpl_FMTym6tUq3kcfUu5Beibi6qamQma` (current master leftover) |
| `956bcf95` | master | last **READY** | `dpl_9HR2R9jGftck1px9YR9BVKFhgRQe` |

Last READY is still **`956bcf95`** (old Walkthru-on-Vercel). Do **not** close #763.

## Nightly `walkthu-nightly`

- Latest READY: master `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`)
- Current master `e3b9e553` Nightly **CANCELED** (`dpl_BGqnzxs1a4Q4wmAtgp3wrcYHrNBA`)
- `qa-evidence` still **BLOCKED** (latest listed BLOCKED `3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). #817 stays closed.

Raw: `watch-445-vercel.json`, `watch-445-heap-peek.json`
