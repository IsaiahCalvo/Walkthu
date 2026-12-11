# Watch window 18 cycle 7 — leftover Vercel `walkthrough` (#763)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **308 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,449 ms**
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-174`) still running at **1,172 s**: heap **8.43 MB**, DOM **958**, listeners **811**, documents **12**, net **51**. Flat vs t8 idle (8.43 MB / 958). t8→this peek heap **+8,960 B**, DOM **−6**. Harvest ~17:40 UTC.

## Leftover project `walkthrough`

Repo `vercel.json` still:

```json
"git": { "deploymentEnabled": { "**": false, "master": true } }
```

`master: true` still lets Git enqueue a production deploy; Ignore Build then **CANCELED**. Latest leftover deploy `dpl_7TXaZPkvEePRdCN2451TpvfrBy4X` (`errorLink` = Vercel ignored-build-step docs). Project `live: false`. Dashboard git integration still creates records for **non-master** `qa-evidence` pushes too.

| SHA | Branch | State | Deployment |
| --- | --- | --- | --- |
| `d16d60b2` | master | **CANCELED** | `dpl_87pKu7EDDjSw2rfi9K3575BMZeuc` |
| `57d9d4e1` | qa-evidence (watch-174) | **CANCELED** | `dpl_7TXaZPkvEePRdCN2451TpvfrBy4X` (latest) |
| `764369c4` | qa-evidence (watch-173) | **CANCELED** | `dpl_D1PAYrTYdcoSxn8GHF5FtCWb1fTx` |
| `6d2a314e` | qa-evidence (watch-172) | **CANCELED** | `dpl_ADCm6mYvoujE2M3MpmbDt5xod339` |
| `7e627abb` | qa-evidence (watch-171) | **CANCELED** | `dpl_J7j9GhBSpyeMSHjpFouHtFsUBsnV` |
| `43090b47` | qa-evidence (watch-170) | **CANCELED** | `dpl_9MELF2ttbub2EU1PQtHhCz1AxRZJ` |
| `df881361` | qa-evidence (watch-169) | **CANCELED** | `dpl_9JBvKTbM9Ehwp6kwZJrQ3UYcbbB8` |
| `956bcf95` | master | last **READY** | `dpl_9HR2R9jGftck1px9YR9BVKFhgRQe` |

Last READY is still **`956bcf95`** (old Walkthru-on-Vercel). Do **not** close #763.

## Nightly `walkthu-nightly`

- Latest READY: master `d16d60b2` (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`)
- `qa-evidence` still **BLOCKED** (latest listed BLOCKED `3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). #817 stays closed.

Raw: `watch-175-vercel.json`
