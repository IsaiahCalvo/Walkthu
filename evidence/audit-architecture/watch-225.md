# Watch window 23 cycle 7 — leftover Vercel `walkthrough` (#763)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **252 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,158 ms**
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-224`) still running at **1,232 s**: heap **8.39 MB**, DOM **958**, listeners **811**, documents **12**, net **51**. Flat vs t8 idle (8.38 MB / 964). t8→this peek heap **+13,056 B**, DOM **−6**. Harvest ~08:40 UTC.

## Leftover project `walkthrough`

Repo `vercel.json` still:

```json
"git": { "deploymentEnabled": { "**": false, "master": true } }
```

`master: true` still lets Git enqueue a production deploy; Ignore Build then **CANCELED**. Latest leftover deploy `dpl_HxQLjEQx83mzgmwdxZpKtj7MzPRY` (`errorLink` = Vercel ignored-build-step docs). Project `live: false`. Dashboard git integration still creates records for **non-master** `qa-evidence` pushes too.

| SHA | Branch | State | Deployment |
| --- | --- | --- | --- |
| `d16d60b2` | master | **CANCELED** | `dpl_87pKu7EDDjSw2rfi9K3575BMZeuc` |
| `11de6da7` | qa-evidence (watch-224) | **CANCELED** | `dpl_HxQLjEQx83mzgmwdxZpKtj7MzPRY` (latest) |
| `434bae57` | qa-evidence (watch-223) | **CANCELED** | `dpl_52wxDnVHUS2LVjwXHzjg8PghXbTN` |
| `9731bba1` | qa-evidence (watch-222) | **CANCELED** | `dpl_67EqgCtmeQ5TMmVRqENo2dBEHQri` |
| `ec875cd9` | qa-evidence (watch-221) | **CANCELED** | `dpl_4oYLgtB77Xoaaonq2gzobeNWuFYm` |
| `14129929` | qa-evidence (watch-220) | **CANCELED** | `dpl_JBJVacj5vPJpBfLWue8DfREX9v9t` |
| `196823d8` | qa-evidence (watch-219) | **CANCELED** | `dpl_2EeF8Lk5GHkwAEERVcQ852boZAZV` |
| `c262f79e` | qa-evidence (watch-214) | **CANCELED** | `dpl_9w5wt6ZjBv2tBKay6KtzkFpBxCx7` |
| `956bcf95` | master | last **READY** | `dpl_9HR2R9jGftck1px9YR9BVKFhgRQe` |

Watch-215–218 still not listed (Vercel coalesced). Last READY is still **`956bcf95`** (old Walkthru-on-Vercel). Do **not** close #763.

## Nightly `walkthu-nightly`

- Latest READY: master `d16d60b2` (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`)
- `qa-evidence` still **BLOCKED** (latest listed BLOCKED `3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). #817 stays closed.

Raw: `watch-225-vercel.json`
