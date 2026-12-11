# Watch window 20 cycle 7 — leftover Vercel `walkthrough` (#763)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **530 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,139 ms**
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-194`) still running at **1,172 s**: heap **9.41 MB**, DOM **958**, listeners **811**, documents **12**, net **50**. Flat vs t8 idle (9.40 MB / 964). t8→this peek heap **+8,960 B**, DOM **−6**. Harvest ~23:40 UTC.

## Leftover project `walkthrough`

Repo `vercel.json` still:

```json
"git": { "deploymentEnabled": { "**": false, "master": true } }
```

`master: true` still lets Git enqueue a production deploy; Ignore Build then **CANCELED**. Latest leftover deploy `dpl_EWWq6VZWL8dr4DGijy42aijjuZxH` (`errorLink` = Vercel ignored-build-step docs). Project `live: false`. Dashboard git integration still creates records for **non-master** `qa-evidence` pushes too.

| SHA | Branch | State | Deployment |
| --- | --- | --- | --- |
| `d16d60b2` | master | **CANCELED** | `dpl_87pKu7EDDjSw2rfi9K3575BMZeuc` |
| `3dde7702` | qa-evidence (watch-194) | **CANCELED** | `dpl_EWWq6VZWL8dr4DGijy42aijjuZxH` (latest) |
| `6b5f2a96` | qa-evidence (watch-193) | **CANCELED** | `dpl_CKTqwQM4oc1F66WVoZFX9ZuM7q19` |
| `bae8334e` | qa-evidence (watch-192) | **CANCELED** | `dpl_4uERA2Tcmdtbqsh5hv7X4LrdCgZS` |
| `4357eaf3` | qa-evidence (watch-191) | **CANCELED** | `dpl_44YuuyiRFyeFeYJuHdjpApv7WjM2` |
| `074f8058` | qa-evidence (watch-190) | **CANCELED** | `dpl_4cZ7k8TRi4zyBTrNxdQFj12nhXtt` |
| `e33a4905` | qa-evidence (watch-184) | **CANCELED** | `dpl_84MPUtDrzsp8xjUCZKnrrbqpGRpE` |
| `956bcf95` | master | last **READY** | `dpl_9HR2R9jGftck1px9YR9BVKFhgRQe` |

Watch-185–189 still not listed (Vercel coalesced). Last READY is still **`956bcf95`** (old Walkthru-on-Vercel). Do **not** close #763.

## Nightly `walkthu-nightly`

- Latest READY: master `d16d60b2` (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`)
- `qa-evidence` still **BLOCKED** (latest listed BLOCKED `3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). #817 stays closed.

Raw: `watch-195-vercel.json`
