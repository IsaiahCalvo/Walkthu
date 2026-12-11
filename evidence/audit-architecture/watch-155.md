# Watch window 16 cycle 7 — leftover Vercel `walkthrough` (#763)

`origin/master` still **`d16d60b2`** (#1020 YAML). Nightly READY of that SHA (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`). Live Pages still `app-B0Zvs1pa.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **288 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,145 ms**
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-154`) still running at **1,202 s**: heap **9.42 MB**, DOM **958**, listeners **811**, documents **12**, net **50**. Flat vs t8 idle (9.42 MB / 958). Harvest ~11:40 UTC.

## Leftover project `walkthrough`

Repo `vercel.json` still:

```json
"git": { "deploymentEnabled": { "**": false, "master": true } }
```

`master: true` still lets Git enqueue a production deploy; Ignore Build then **CANCELED**. Latest leftover deploy `dpl_8zCVH9MXeYaKDH9w45K6Vt4GPPJw` (`errorLink` = Vercel ignored-build-step docs). Project `live: false`. Dashboard git integration still creates records for **non-master** `qa-evidence` pushes too.

| SHA | Branch | State | Deployment |
| --- | --- | --- | --- |
| `d16d60b2` | master | **CANCELED** | `dpl_87pKu7EDDjSw2rfi9K3575BMZeuc` |
| `8cedbf00` | qa-evidence (watch-154) | **CANCELED** | `dpl_8zCVH9MXeYaKDH9w45K6Vt4GPPJw` (latest) |
| `56a7865c` | qa-evidence (watch-153) | **CANCELED** | `dpl_4uVGPwfrXhqacxuqS4eqtXKfoCGB` |
| `21890542` | qa-evidence (watch-152) | **CANCELED** | `dpl_CrDeMcGQ2NjpTcR9eCx6vL9bM9Eb` |
| `c69aee80` | qa-evidence (watch-151) | **CANCELED** | `dpl_H56FGjJzDUUEemCC7fpQQKVJZtVv` |
| `4216e9f1` | qa-evidence (watch-150) | **CANCELED** | `dpl_4iKrMkkDFGGTsEHywxMZedgGxUEL` |
| `3a2d3356` | qa-evidence (watch-149) | **CANCELED** | `dpl_cPWcwnjirreaeVoFhnmhAahuVWtW` |
| `956bcf95` | master | last **READY** | `dpl_9HR2R9jGftck1px9YR9BVKFhgRQe` |

Last READY is still **`956bcf95`** (old Walkthru-on-Vercel). Do **not** close #763.

## Nightly `walkthu-nightly`

- Latest READY: master `d16d60b2` (`dpl_Gnn6nfDR8ikohxy5EoKDez9iELha`)
- `qa-evidence` still **BLOCKED** (latest listed BLOCKED `3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). #817 stays closed.

Raw: `watch-155-vercel.json`
