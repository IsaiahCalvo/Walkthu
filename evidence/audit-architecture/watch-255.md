# Watch window 26 cycle 7 — leftover Vercel `walkthrough` (#763)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **276 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,175 ms** (watch-252)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-254`) still running at **1,202 s**: heap **9.41 MB**, DOM **958**, listeners **811**, documents **12**, net **51**. Flat vs t8 (9.41 MB / 964). t8→this peek heap **+8,960 B**, DOM **−6**. Harvest ~17:40 UTC.

## Leftover project `walkthrough`

Repo `vercel.json` still:

```json
"git": { "deploymentEnabled": { "**": false, "master": true } }
```

`master: true` still lets Git enqueue a production deploy; Ignore Build then **CANCELED**. Latest leftover deploy `dpl_CrmmD7pUbB3Gpk3ZnYECXCXn6MzH` (`errorLink` = Vercel ignored-build-step docs). Project `live: false`. Dashboard git integration still creates records for **non-master** `qa-evidence` pushes too.

| SHA | Branch | State | Deployment |
| --- | --- | --- | --- |
| `d16d60b2` | master | **CANCELED** | `dpl_87pKu7EDDjSw2rfi9K3575BMZeuc` |
| `1b204e24` | qa-evidence (watch-254) | **CANCELED** | `dpl_CrmmD7pUbB3Gpk3ZnYECXCXn6MzH` (latest) |
| `2c19434f` | qa-evidence (watch-253) | **CANCELED** | `dpl_9VxpVkZ1EDB48MPRAap9DviQbUe2` |
| `5efab48d` | qa-evidence (watch-252) | **CANCELED** | `dpl_DZpLkuanhNJegKMKGUv34NwHSDT6` |
| `b5a03763` | qa-evidence (watch-251) | **CANCELED** | `dpl_4ZcCx8fkeMJu32KFKJQWjs5Ca6i6` |
| `61c133f2` | qa-evidence (watch-250) | **CANCELED** | `dpl_47zvmCDQyQrbqW1uCqAG9Eih1sRG` |
| `19750848` | qa-evidence (watch-248) | **CANCELED** | `dpl_F5pTuNvMFwCkP7cQceQZnY212bgV` |
| `468bfef5` | qa-evidence (watch-244) | **CANCELED** | `dpl_3dsFDCKe8sKgYzsxTmER1XvQkJVt` |
| `956bcf95` | master | last **READY** | `dpl_9HR2R9jGftck1px9YR9BVKFhgRQe` |

Watch-249, 247, 246, 245 still not listed (Vercel coalesced). Last READY is still **`956bcf95`** (old Walkthru-on-Vercel). Do **not** close #763.

## Nightly `walkthu-nightly`

- Latest READY: master `d16d60b2` (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`)
- `qa-evidence` still **BLOCKED** (latest listed BLOCKED `3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). #817 stays closed.

Raw: `watch-255-vercel.json`
