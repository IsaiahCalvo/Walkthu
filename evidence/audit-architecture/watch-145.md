# Watch window 15 cycle 7 — leftover Vercel `walkthrough` (#763)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **253 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,141 ms**
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-144`) still running at **1,202 s**: heap **8.43 MB**, DOM **958**, listeners **811**, documents **12**, net **51**. Flat vs t8 idle (8.43 MB / 958). Harvest ~08:40 UTC.

## Leftover project `walkthrough`

Repo `vercel.json` still:

```json
"git": { "deploymentEnabled": { "**": false, "master": true } }
```

`master: true` still lets Git enqueue a production deploy; Ignore Build then **CANCELED**. Latest leftover deploy `dpl_GYD9E3cN3bF3DLvdxcy9oaQbShpR` (`errorLink` = Vercel ignored-build-step docs). Project `live: false`. Dashboard git integration still creates records for **non-master** `qa-evidence` pushes too.

| SHA | Branch | State | Deployment |
| --- | --- | --- | --- |
| `d16d60b2` | master | **CANCELED** | `dpl_87pKu7EDDjSw2rfi9K3575BMZeuc` |
| `9dd54697` | qa-evidence (watch-144) | **CANCELED** | `dpl_GYD9E3cN3bF3DLvdxcy9oaQbShpR` (latest) |
| `ea6e6a45` | qa-evidence (watch-143) | **CANCELED** | `dpl_Hch8hNJj5Bkad8SMxXpKA4tvNR3t` |
| `c5d18b33` | qa-evidence (watch-142) | **CANCELED** | `dpl_Cu7hYbEGUWpNJZ9QF8Kxz1gqbjfo` |
| `ffc005e8` | qa-evidence (watch-141) | **CANCELED** | `dpl_CskooKuhYS78m4F2WUNh1eoEMtaJ` |
| `5777044d` | qa-evidence (watch-140) | **CANCELED** | `dpl_82bMhqBXDgn4JpKfAWXM7iQ2JLHw` |
| `05d451f4` | qa-evidence (watch-139) | **CANCELED** | `dpl_4ECAHtPNoerGZkmUjwXm7xARTY3r` |
| `956bcf95` | master | last **READY** | `dpl_9HR2R9jGftck1px9YR9BVKFhgRQe` |

Last READY is still **`956bcf95`** (old Walkthru-on-Vercel). Do **not** close #763.

## Nightly `walkthu-nightly`

- Latest READY: master `d16d60b2` (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`)
- `qa-evidence` still **BLOCKED** (latest listed BLOCKED `3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). #817 stays closed.

Raw: `watch-145-vercel.json`
