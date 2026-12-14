# Watch window 37 cycle 7 — leftover Vercel `walkthrough` (#763)

`origin/master` still **`e3d5943d`** (#1047 hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages still `app-BgyHRw60.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **278 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control last **5,160 ms** (watch-362)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-364`) still running at **1,112 s**: heap **8.06 MB**, DOM **959**, listeners **811**, documents **12**, net **50**. Flat vs t8 (8.05 MB / 965). t8→this peek heap **+13,060 B**, DOM **−6**. Harvest ~03:00 UTC.

## Leftover project `walkthrough`

Repo `vercel.json` still:

```json
"git": { "deploymentEnabled": { "**": false, "master": true } }
```

`master: true` still lets Git enqueue a production deploy; Ignore Build then **CANCELED**. Latest leftover deploy `dpl_DWbyjqutvdp5HquzbLon3vcMQ2Qc` (`errorLink` ignored-build-step). Project `live: false`. Dashboard git integration still creates records for **non-master** `qa-evidence` pushes too.

Current `origin/master` `e3d5943d` has **0** leftover deploys (sha filter). Latest listed leftover on `master` is still `d16d60b2` (`dpl_87pKu7EDDjSw2rfi9K3575BMZeuc`).

| SHA | Branch | State | Deployment |
| --- | --- | --- | --- |
| `d16d60b2` | master | **CANCELED** | `dpl_87pKu7EDDjSw2rfi9K3575BMZeuc` (latest listed master leftover) |
| `a88bf5ce` | qa-evidence (watch-364) | **CANCELED** | `dpl_DWbyjqutvdp5HquzbLon3vcMQ2Qc` (latest) |
| `045c6a72` | qa-evidence (watch-363) | **CANCELED** | `dpl_7Kv1MWZze7k6Pyamo4xJcjaM7UnV` |
| `0ac68ae6` | qa-evidence (watch-361) | **CANCELED** | `dpl_7rJ3kidNhct8Xtjcb4EEPzyFcYib` |
| `05b6f238` | qa-evidence (watch-359) | **CANCELED** | `dpl_AAD5E4TihqQ7bEWTcqEycy32rLTG` |
| `fd662690` | qa-evidence (watch-355) | **CANCELED** | `dpl_4hfzKwdjeJ2rvaHxmZQju5pDF4vq` |
| `7e39553e` | qa-evidence (watch-353) | **CANCELED** | `dpl_5CPn4fJdndgZMBVbBLr2Gg9SFMZq` |
| `a9453614` | qa-evidence (watch-351) | **CANCELED** | `dpl_DBr4sWDA5BvzBF5GrvAKX8mZV42E` |
| `9b00d725` | qa-evidence (watch-349) | **CANCELED** | `dpl_CANJtAZxzryxKQrg73A6ZZG1z8M7` |
| `956bcf95` | master | last **READY** | `dpl_9HR2R9jGftck1px9YR9BVKFhgRQe` |

Watch-362 `526572a8`, watch-360 `66d0960e`, watch-358 / 357 / 356 / 354 / 352 still not listed (Vercel coalesced). Last READY is still **`956bcf95`** (old Walkthru-on-Vercel). Do **not** close #763.

## Nightly `walkthu-nightly`

- Latest READY: master `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet
- `qa-evidence` still **BLOCKED** (latest listed BLOCKED `3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). #817 stays closed.

Raw: `watch-365-vercel.json`
