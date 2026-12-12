# Watch window 27 cycle 7 — leftover Vercel `walkthrough` (#763)

`origin/master` still **`9aef86ac`** (#1042 auth-link hash). Nightly latest listed READY still `ddd6300d` (`dpl_4VEq18T1B67Dh7ZenJB1HU8xWAbG`). Live Pages still `app-DR9LaSYY.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **306 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,176 ms** (watch-262)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-264`) still running at **1,202 s**: heap **8.08 MB**, DOM **958**, listeners **811**, documents **12**, net **50**. Flat vs t8 (8.07 MB / 964). t8→this peek heap **+8,960 B**, DOM **−6**. Harvest ~20:40 UTC.

## Leftover project `walkthrough`

Repo `vercel.json` still:

```json
"git": { "deploymentEnabled": { "**": false, "master": true } }
```

`master: true` still lets Git enqueue a production deploy; Ignore Build then **CANCELED**. Latest leftover deploy `dpl_F485m49gxVm8nLBD4LD7dYyybxqC` (`errorLink` = Vercel ignored-build-step docs). Project `live: false`. Dashboard git integration still creates records for **non-master** `qa-evidence` pushes too.

Current `origin/master` `9aef86ac` has **0** leftover deploys (sha filter). Latest listed leftover on `master` is still `d16d60b2` (`dpl_87pKu7EDDjSw2rfi9K3575BMZeuc`).

| SHA | Branch | State | Deployment |
| --- | --- | --- | --- |
| `d16d60b2` | master | **CANCELED** | `dpl_87pKu7EDDjSw2rfi9K3575BMZeuc` (latest listed master leftover) |
| `4426bffc` | qa-evidence (watch-264) | **CANCELED** | `dpl_F485m49gxVm8nLBD4LD7dYyybxqC` (latest) |
| `1543b502` | qa-evidence (watch-263) | **CANCELED** | `dpl_8DPi25wVeVbDfZSEKZKEkUgf9vQ9` |
| `0af1a246` | qa-evidence (watch-261) | **CANCELED** | `dpl_DdqcYkJAQ99v9r3bECce2h7ikfMf` |
| `2a8ecd5d` | qa-evidence (watch-260) | **CANCELED** | `dpl_BVaijE9kUE5DrFZ2FACRcDaj1hmh` |
| `fe42177c` | qa-evidence (watch-259) | **CANCELED** | `dpl_ApW6KgoBBVuad6nzYERC6uZzirmN` |
| `1b204e24` | qa-evidence (watch-254) | **CANCELED** | `dpl_CrmmD7pUbB3Gpk3ZnYECXCXn6MzH` |
| `956bcf95` | master | last **READY** | `dpl_9HR2R9jGftck1px9YR9BVKFhgRQe` |

Watch-262 `9118fdad` still not listed (Vercel coalesced). Last READY is still **`956bcf95`** (old Walkthru-on-Vercel). Do **not** close #763.

## Nightly `walkthu-nightly`

- Latest READY: master `ddd6300d` (`dpl_4VEq18T1B67Dh7ZenJB1HU8xWAbG`)
- `qa-evidence` still **BLOCKED** (latest listed BLOCKED `3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). #817 stays closed.

Raw: `watch-265-vercel.json`
