# Watch window 40 cycle 7 — leftover Vercel `walkthrough` (#763)

`origin/master` still **`7efa49e2`** (#1124 KAL-953 phone engine plan tools). Nightly latest listed READY of `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`); current master Nightly **CANCELED** (`dpl_7RDRUmRDVqgzVBLwEmkvs5CLSFRM`). Live Pages still `app-CezY70Fr.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-BVtqzwb2.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close. Do not reopen #817.

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **321 ms**, no Cache-Control
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,702 ms** on `app-CezY70Fr.js` (watch-392)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (do not reopen)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-394`) still running at **1,172 s**: heap **8.90 MB**, DOM **977**, listeners **853**, documents **12**, net **65**. Flat vs t8 idle (8.89 MB / 983). t8→this peek heap **+13,200 B**, DOM **−6**. Heap frozen vs idle-511s (**8,898,436 B** both). Harvest ~11:20 UTC.

## Leftover project `walkthrough`

Repo `vercel.json` still:

```json
"git": { "deploymentEnabled": { "**": false, "master": true } }
```

`master: true` still lets Git enqueue a production deploy; Ignore Build then **CANCELED**. Latest leftover deploy `dpl_AT7TCHwcGJcGXpoUEr7TWa3g3ie3` (`errorLink` ignored-build-step). Project `live: false`. Dashboard git integration still creates records for **non-master** `qa-evidence` pushes too.

Current `origin/master` `7efa49e2` leftover: **1** CANCELED production (`dpl_8xWFNakGnEkGeSjGJJ3kNKHQeVby`, ignored-build-step).

| SHA | Branch | State | Deployment |
| --- | --- | --- | --- |
| `7efa49e2` | master | **CANCELED** | `dpl_8xWFNakGnEkGeSjGJJ3kNKHQeVby` (current master leftover) |
| `2ddd1715` | qa-evidence (watch-394) | **CANCELED** | `dpl_AT7TCHwcGJcGXpoUEr7TWa3g3ie3` (latest) |
| `179a2490` | qa-evidence (watch-393) | **CANCELED** | `dpl_DcaptZk5Uwhje8iJaAEfEZm4WR9D` |
| `4a653ac1` | qa-evidence (watch-392) | **CANCELED** | `dpl_3EGxcXurV8ZQLMHvMXPbp7qnLJQu` |
| `0550b7f6` | qa-evidence (watch-391) | **CANCELED** | `dpl_J4ZaiczspyCDhJ9Lp61QcSiMQHA4` |
| `9c69345b` | qa-evidence (watch-390) | **CANCELED** | `dpl_8MDBuRdXJKdQxXTgq6AxyMcJEeHk` |
| `956bcf95` | master | last **READY** | `dpl_9HR2R9jGftck1px9YR9BVKFhgRQe` |

Last READY is still **`956bcf95`** (old Walkthru-on-Vercel). Do **not** close #763.

## Nightly `walkthu-nightly`

- Latest READY: master `b4ce9f30` (`dpl_D9Kyv5S3f1CcjHsceLXhuucwzoJb`)
- Current master `7efa49e2` Nightly **CANCELED** (`dpl_7RDRUmRDVqgzVBLwEmkvs5CLSFRM`)
- `qa-evidence` still **BLOCKED** (latest listed BLOCKED `3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). #817 stays closed.

Raw: `watch-395-vercel.json`
