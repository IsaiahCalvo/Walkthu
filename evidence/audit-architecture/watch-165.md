# Watch window 17 cycle 7 — leftover Vercel `walkthrough` (#763)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **353 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,153 ms**
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-164`) still running at **1,202 s**: heap **9.42 MB**, DOM **958**, listeners **811**, documents **12**, net **50**. Flat vs t8 idle (9.42 MB / 958). Harvest ~14:40 UTC.

## Leftover project `walkthrough`

Repo `vercel.json` still:

```json
"git": { "deploymentEnabled": { "**": false, "master": true } }
```

`master: true` still lets Git enqueue a production deploy; Ignore Build then **CANCELED**. Latest leftover deploy `dpl_GWpTGAkG5cd7cNsASpAEEqYyzDoJ` (`errorLink` = Vercel ignored-build-step docs). Project `live: false`. Dashboard git integration still creates records for **non-master** `qa-evidence` pushes too.

| SHA | Branch | State | Deployment |
| --- | --- | --- | --- |
| `d16d60b2` | master | **CANCELED** | `dpl_87pKu7EDDjSw2rfi9K3575BMZeuc` |
| `3fde5422` | qa-evidence (watch-164) | **CANCELED** | `dpl_GWpTGAkG5cd7cNsASpAEEqYyzDoJ` (latest) |
| `c2e44a2b` | qa-evidence (watch-163) | **CANCELED** | `dpl_F74DF3RpWEBjyHdcx7oX56Qb6K2i` |
| `44b4710c` | qa-evidence (watch-162) | **CANCELED** | `dpl_C8jjaemKEJkW7NiMis5jFzo8HqWn` |
| `7fccc253` | qa-evidence (watch-161) | **CANCELED** | `dpl_7kdszsynaUzmMFcRYdvEP6fXkN8S` |
| `6e8ed7ec` | qa-evidence (watch-160) | **CANCELED** | `dpl_3JJ91a2hCzy8bkpCYH8JfQ9CZivw` |
| `67fd9574` | qa-evidence (watch-159) | **CANCELED** | `dpl_J7ViPUhPeX5quQ7sK4StyVCyZU8Q` |
| `956bcf95` | master | last **READY** | `dpl_9HR2R9jGftck1px9YR9BVKFhgRQe` |

Last READY is still **`956bcf95`** (old Walkthru-on-Vercel). Do **not** close #763.

## Nightly `walkthu-nightly`

- Latest READY: master `d16d60b2` (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`)
- `qa-evidence` still **BLOCKED** (latest listed BLOCKED `3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). #817 stays closed.

Raw: `watch-165-vercel.json`
