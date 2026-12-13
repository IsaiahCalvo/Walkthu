# Watch window 30 cycle 7 — leftover Vercel `walkthrough` (#763)

`origin/master` still **`e3d5943d`** (#1047 hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages still `app-BgyHRw60.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **269 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,222 ms** (watch-292)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-294`) still running at **1,232 s**: heap **8.41 MB**, DOM **959**, listeners **811**, documents **12**, net **51**. Flat vs t8 (8.39 MB / 965). t8→this peek heap **+13,032 B**, DOM **−6**. Harvest ~05:40 UTC.

## Leftover project `walkthrough`

Repo `vercel.json` still:

```json
"git": { "deploymentEnabled": { "**": false, "master": true } }
```

`master: true` still lets Git enqueue a production deploy; Ignore Build then **CANCELED**. Latest leftover deploy `dpl_BLVwoDpKPHUgK7mh4tYRGtJwzCXD` (`errorLink` = Vercel ignored-build-step docs). Project `live: false`. Dashboard git integration still creates records for **non-master** `qa-evidence` pushes too.

Current `origin/master` `e3d5943d` has **0** leftover deploys (sha filter). Latest listed leftover on `master` is still `d16d60b2` (`dpl_87pKu7EDDjSw2rfi9K3575BMZeuc`).

| SHA | Branch | State | Deployment |
| --- | --- | --- | --- |
| `d16d60b2` | master | **CANCELED** | `dpl_87pKu7EDDjSw2rfi9K3575BMZeuc` (latest listed master leftover) |
| `3e1240ef` | qa-evidence (watch-293) | **CANCELED** | `dpl_BLVwoDpKPHUgK7mh4tYRGtJwzCXD` (latest) |
| `9e306c83` | qa-evidence (watch-291) | **CANCELED** | `dpl_538ucMBEq3egjCjc1eHRKBuEcETd` |
| `8df35195` | qa-evidence (watch-290) | **CANCELED** | `dpl_5E9dSMKVw8ai8rLZvP8p8mYW6STr` |
| `7cfa8f55` | qa-evidence (watch-288) | **CANCELED** | `dpl_3VZnriL3dx4WsfqPMwAswvEdAh13` |
| `565a928b` | qa-evidence (watch-284) | **CANCELED** | `dpl_BRAZxgNXQKUChc87qDm2s2G9ytAN` |
| `67c1f31b` | qa-evidence (watch-283) | **CANCELED** | `dpl_psminu9LUX7CbGAJTbWmM64DBvRc` |
| `956bcf95` | master | last **READY** | `dpl_9HR2R9jGftck1px9YR9BVKFhgRQe` |

Watch-294 `ffbeb978` / 292 `a88c7d66` / 289 `2c4693f8` still not listed (Vercel coalesced). Last READY is still **`956bcf95`** (old Walkthru-on-Vercel). Do **not** close #763.

## Nightly `walkthu-nightly`

- Latest READY: master `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet
- `qa-evidence` still **BLOCKED** (latest listed BLOCKED `3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). #817 stays closed.

Raw: `watch-295-vercel.json`
