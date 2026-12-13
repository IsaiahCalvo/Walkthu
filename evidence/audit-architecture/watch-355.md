# Watch window 36 cycle 7 — leftover Vercel `walkthrough` (#763)

`origin/master` still **`e3d5943d`** (#1047 hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages still `app-BgyHRw60.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **316 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,189 ms** (watch-352)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-354`) still running at **1,172 s**: heap **8.05 MB**, DOM **959**, listeners **811**, documents **12**, net **51**. Flat vs t8 (8.04 MB / 965). t8→this peek heap **+8,936 B**, DOM **−6**. Harvest ~00:00 UTC.

## Leftover project `walkthrough`

Repo `vercel.json` still:

```json
"git": { "deploymentEnabled": { "**": false, "master": true } }
```

`master: true` still lets Git enqueue a production deploy; Ignore Build then **CANCELED**. Latest leftover deploy `dpl_5CPn4fJdndgZMBVbBLr2Gg9SFMZq` (`errorLink` ignored-build-step). Project `live: false`. Dashboard git integration still creates records for **non-master** `qa-evidence` pushes too.

Current `origin/master` `e3d5943d` has **0** leftover deploys (sha filter). Latest listed leftover on `master` is still `d16d60b2` (`dpl_87pKu7EDDjSw2rfi9K3575BMZeuc`).

| SHA | Branch | State | Deployment |
| --- | --- | --- | --- |
| `d16d60b2` | master | **CANCELED** | `dpl_87pKu7EDDjSw2rfi9K3575BMZeuc` (latest listed master leftover) |
| `7e39553e` | qa-evidence (watch-353) | **CANCELED** | `dpl_5CPn4fJdndgZMBVbBLr2Gg9SFMZq` (latest) |
| `a9453614` | qa-evidence (watch-351) | **CANCELED** | `dpl_DBr4sWDA5BvzBF5GrvAKX8mZV42E` |
| `9b00d725` | qa-evidence (watch-349) | **CANCELED** | `dpl_CANJtAZxzryxKQrg73A6ZZG1z8M7` |
| `0e3b648a` | qa-evidence (watch-344) | **CANCELED** | `dpl_59nkzMw3sxz7EjuFSQVjCo2cx3XU` |
| `8aa44030` | qa-evidence (watch-342) | **CANCELED** | `dpl_BXpARvZMitqUNKQHBu1ANMfu8xU4` |
| `10efc84c` | qa-evidence (watch-339) | **CANCELED** | `dpl_8SvTC6jPxoSGeDQtMYerMo4hNA2t` |
| `a6de1d61` | qa-evidence (watch-334) | **CANCELED** | `dpl_ANyp2dPLC76Rnkqm36vKjtfMi1Ge` |
| `176bce59` | qa-evidence (watch-325) | **CANCELED** | `dpl_vq9C3ohWHGrbLBoQ4rgVKqD3Mrb3` |
| `4f3c54de` | qa-evidence (watch-322) | **CANCELED** | `dpl_5uLgHV6MHCGizV5joCEnwidBCERy` |
| `956bcf95` | master | last **READY** | `dpl_9HR2R9jGftck1px9YR9BVKFhgRQe` |

Watch-354 `c0a35c82`, watch-352 `c6831018`, and watch-343 / 345–348 / 350 still not listed (Vercel coalesced). Last READY is still **`956bcf95`** (old Walkthru-on-Vercel). Do **not** close #763.

## Nightly `walkthu-nightly`

- Latest READY: master `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet
- `qa-evidence` still **BLOCKED** (latest listed BLOCKED `3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). #817 stays closed.

Raw: `watch-355-vercel.json`
