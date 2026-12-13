# Watch window 32 cycle 7 — leftover Vercel `walkthrough` (#763)

`origin/master` still **`e3d5943d`** (#1047 hold `/auth` sign-in button space). Nightly latest listed READY of `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet. Live Pages still `app-BgyHRw60.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **387 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,163 ms** (watch-312)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-314`) still running at **1,172 s**: heap **8.05 MB**, DOM **959**, listeners **811**, documents **12**, net **51**. Flat vs t8 (8.04 MB / 965). t8→this peek heap **+9,000 B**, DOM **−6**. Harvest ~11:40 UTC.

## Leftover project `walkthrough`

Repo `vercel.json` still:

```json
"git": { "deploymentEnabled": { "**": false, "master": true } }
```

`master: true` still lets Git enqueue a production deploy; Ignore Build then **CANCELED**. Latest leftover deploy `dpl_9g5WX131KT5vorHXvEei5rttxkmE` (`errorLink` = Vercel ignored-build-step docs). Project `live: false`. Dashboard git integration still creates records for **non-master** `qa-evidence` pushes too.

Current `origin/master` `e3d5943d` has **0** leftover deploys (sha filter). Latest listed leftover on `master` is still `d16d60b2` (`dpl_87pKu7EDDjSw2rfi9K3575BMZeuc`).

| SHA | Branch | State | Deployment |
| --- | --- | --- | --- |
| `d16d60b2` | master | **CANCELED** | `dpl_87pKu7EDDjSw2rfi9K3575BMZeuc` (latest listed master leftover) |
| `2b8ee3c6` | qa-evidence (watch-314) | **CANCELED** | `dpl_9g5WX131KT5vorHXvEei5rttxkmE` (latest) |
| `e637412d` | qa-evidence (watch-308 close) | **CANCELED** | `dpl_ur9JjjJBiqVAfgXNVvENsRj9ELxm` |
| `6fc82529` | qa-evidence (watch-303) | **CANCELED** | `dpl_DWKnpvYc4ibPojiVBYauHxp2Vq9D` |
| `55e1f4ab` | qa-evidence (watch-301) | **CANCELED** | `dpl_35WoLyPbs7MPcZmtLiN9YthufqGT` |
| `b2e45437` | qa-evidence (watch-300) | **CANCELED** | `dpl_9Ct2TGzJMmUNYFf9Hof5GHuS8DTn` |
| `956bcf95` | master | last **READY** | `dpl_9HR2R9jGftck1px9YR9BVKFhgRQe` |

Watch-313 `5fc6530a` / 312 `0f79a086` / 311 `96f62b0b` / 310 `b2994ef9` / 309 `febf6282` still not listed (Vercel coalesced). Last READY is still **`956bcf95`** (old Walkthru-on-Vercel). Do **not** close #763.

## Nightly `walkthu-nightly`

- Latest READY: master `b4180af8` (`dpl_5ojYbtnK1H1mf9Nq9YtEqX8aSR9P`); `e3d5943d` not listed yet
- `qa-evidence` still **BLOCKED** (latest listed BLOCKED `3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). #817 stays closed.

Raw: `watch-315-vercel.json`
