# Watch window 25 cycle 7 — leftover Vercel `walkthrough` (#763)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **303 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,119 ms** (watch-242)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-244`) still running at **1,233 s**: heap **9.41 MB**, DOM **958**, listeners **811**, documents **12**, net **51**. Flat vs t8 (9.40 MB / 964). t8→this peek heap **+8,972 B**, DOM **−6**. Harvest ~14:40 UTC.

## Leftover project `walkthrough`

Repo `vercel.json` still:

```json
"git": { "deploymentEnabled": { "**": false, "master": true } }
```

`master: true` still lets Git enqueue a production deploy; Ignore Build then **CANCELED**. Latest leftover deploy `dpl_3dsFDCKe8sKgYzsxTmER1XvQkJVt` (`errorLink` = Vercel ignored-build-step docs). Project `live: false`. Dashboard git integration still creates records for **non-master** `qa-evidence` pushes too.

| SHA | Branch | State | Deployment |
| --- | --- | --- | --- |
| `d16d60b2` | master | **CANCELED** | `dpl_87pKu7EDDjSw2rfi9K3575BMZeuc` |
| `468bfef5` | qa-evidence (watch-244) | **CANCELED** | `dpl_3dsFDCKe8sKgYzsxTmER1XvQkJVt` (latest) |
| `91993456` | qa-evidence (watch-243) | **CANCELED** | `dpl_2Nzbzd73U8yCDy4PCn7oBwAUQBep` |
| `63779447` | qa-evidence (watch-242) | **CANCELED** | `dpl_FC7Dmp5bjnna7GtHuuDgtv5brzzM` |
| `ef555cbc` | qa-evidence (watch-241) | **CANCELED** | `dpl_EfU5NZmVJeQk8SkPBqn6Hh9Vvf7S` |
| `dc52a277` | qa-evidence (watch-240) | **CANCELED** | `dpl_6ybmAuc2ZvP2NZLgmDzPcjnun5zE` |
| `9b013582` | qa-evidence (watch-238) | **CANCELED** | `dpl_4LS1oSGUpgqDCCj6nBCq4i7HYra5` |
| `2db0c3e8` | qa-evidence (watch-234) | **CANCELED** | `dpl_Gd3UfCG4X7oGq9js5VTb9MNc96gt` |
| `956bcf95` | master | last **READY** | `dpl_9HR2R9jGftck1px9YR9BVKFhgRQe` |

Watch-235–237 and watch-239 still not listed (Vercel coalesced). Last READY is still **`956bcf95`** (old Walkthru-on-Vercel). Do **not** close #763.

## Nightly `walkthu-nightly`

- Latest READY: master `d16d60b2` (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`)
- `qa-evidence` still **BLOCKED** (latest listed BLOCKED `3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). #817 stays closed.

Raw: `watch-245-vercel.json`
