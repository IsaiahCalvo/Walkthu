# Watch window 22 cycle 7 — leftover Vercel `walkthrough` (#763)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **274 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,184 ms**
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-214`) still running at **1,232 s**: heap **8.04 MB**, DOM **958**, listeners **811**, documents **12**, net **50**. Flat vs t8 idle (8.03 MB / 964). t8→this peek heap **+13,016 B**, DOM **−6**. Harvest ~05:40 UTC.

## Leftover project `walkthrough`

Repo `vercel.json` still:

```json
"git": { "deploymentEnabled": { "**": false, "master": true } }
```

`master: true` still lets Git enqueue a production deploy; Ignore Build then **CANCELED**. Latest leftover deploy `dpl_9w5wt6ZjBv2tBKay6KtzkFpBxCx7` (`errorLink` = Vercel ignored-build-step docs). Project `live: false`. Dashboard git integration still creates records for **non-master** `qa-evidence` pushes too.

| SHA | Branch | State | Deployment |
| --- | --- | --- | --- |
| `d16d60b2` | master | **CANCELED** | `dpl_87pKu7EDDjSw2rfi9K3575BMZeuc` |
| `c262f79e` | qa-evidence (watch-214) | **CANCELED** | `dpl_9w5wt6ZjBv2tBKay6KtzkFpBxCx7` (latest) |
| `1c64d63e` | qa-evidence (watch-213) | **CANCELED** | `dpl_2UdUAgwFeTLMygkL1u9GyDK6bs1s` |
| `d153ddb1` | qa-evidence (watch-212) | **CANCELED** | `dpl_BrEHdKXniNkWwwrZsftCXxY7Y8qr` |
| `3ba9ab8e` | qa-evidence (watch-211) | **CANCELED** | `dpl_2wkoau7Bebw1ZPBcjiXcqyh2Vpf4` |
| `57d11d1e` | qa-evidence (watch-210) | **CANCELED** | `dpl_DBaafzqnVJ1mDtqFawysyzNhXFRe` |
| `54c6d5e6` | qa-evidence (watch-204) | **CANCELED** | `dpl_EvqYejiZEu8NHBjoAdX1UzEyxZBA` |
| `956bcf95` | master | last **READY** | `dpl_9HR2R9jGftck1px9YR9BVKFhgRQe` |

Watch-205–209 still not listed (Vercel coalesced). Last READY is still **`956bcf95`** (old Walkthru-on-Vercel). Do **not** close #763.

## Nightly `walkthu-nightly`

- Latest READY: master `d16d60b2` (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`)
- `qa-evidence` still **BLOCKED** (latest listed BLOCKED `3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). #817 stays closed.

Raw: `watch-215-vercel.json`
