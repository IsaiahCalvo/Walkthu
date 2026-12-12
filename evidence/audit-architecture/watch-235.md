# Watch window 24 cycle 7 — leftover Vercel `walkthrough` (#763)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **268 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,128 ms**
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-234`) still running at **1,202 s**: heap **8.42 MB**, DOM **958**, listeners **811**, documents **12**, net **51**. Flat vs t8 idle (8.42 MB / 964). t8→this peek heap **+9,008 B**, DOM **−6**. Harvest ~11:40 UTC.

## Leftover project `walkthrough`

Repo `vercel.json` still:

```json
"git": { "deploymentEnabled": { "**": false, "master": true } }
```

`master: true` still lets Git enqueue a production deploy; Ignore Build then **CANCELED**. Latest leftover deploy `dpl_Gd3UfCG4X7oGq9js5VTb9MNc96gt` (`errorLink` = Vercel ignored-build-step docs). Project `live: false`. Dashboard git integration still creates records for **non-master** `qa-evidence` pushes too.

| SHA | Branch | State | Deployment |
| --- | --- | --- | --- |
| `d16d60b2` | master | **CANCELED** | `dpl_87pKu7EDDjSw2rfi9K3575BMZeuc` |
| `2db0c3e8` | qa-evidence (watch-234) | **CANCELED** | `dpl_Gd3UfCG4X7oGq9js5VTb9MNc96gt` (latest) |
| `85fef8f6` | qa-evidence (watch-233) | **CANCELED** | `dpl_8grA4UPVQ6kLXEdGL1gNoJ9XhnNU` |
| `99d33afe` | qa-evidence (watch-232) | **CANCELED** | `dpl_7zvperajvj2QbTsZmdKHUDLCcEZ5` |
| `9d2d173f` | qa-evidence (watch-231) | **CANCELED** | `dpl_GYZKgZ5fFPSb4HXEU4YshskHrTyY` |
| `da9c38e7` | qa-evidence (watch-230) | **CANCELED** | `dpl_Dodcj7W3o4WijTbtgdst2jbUZJZo` |
| `5e7b4f2c` | qa-evidence (watch-229) | **CANCELED** | `dpl_3QNxksMzy8z1tim2CFHTCfuEgP2m` |
| `11de6da7` | qa-evidence (watch-224) | **CANCELED** | `dpl_HxQLjEQx83mzgmwdxZpKtj7MzPRY` |
| `956bcf95` | master | last **READY** | `dpl_9HR2R9jGftck1px9YR9BVKFhgRQe` |

Watch-225–228 still not listed (Vercel coalesced). Last READY is still **`956bcf95`** (old Walkthru-on-Vercel). Do **not** close #763.

## Nightly `walkthu-nightly`

- Latest READY: master `d16d60b2` (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`)
- `qa-evidence` still **BLOCKED** (latest listed BLOCKED `3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). #817 stays closed.

Raw: `watch-235-vercel.json`
