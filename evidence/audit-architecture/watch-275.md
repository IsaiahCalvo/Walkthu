# Watch window 28 cycle 7 — leftover Vercel `walkthrough` (#763)

`origin/master` still **`f930af27`** (#1038 controls match Survey). Nightly READY of that SHA (`dpl_8jqjNfTmb2KqxNm6fvMw3shN4kgo`). Live Pages still `app-tod6Q-1O.js`. Home still modulepreloads `vendor-editor-BYEsJdUD.js` + `vendor-pdfjs-D1Jhe0SC.js`. `qa-evidence` Nightly **BLOCKED**. No live sign-in. No product PR.

Nothing in #759–#891 to close:

- [#764](https://github.com/IsaiahCalvo/Walkthu/issues/764): pdfium **4,626,775 B**, `max-age=0`
- [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759): manifest **473 B** Function, TTFB **391 ms**
- [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761): Home still modulepreloads editor + pdfjs; Fast 3G first control **5,266 ms** (watch-272)
- [#886](https://github.com/IsaiahCalvo/Walkthu/issues/886): `/cmaps/UniJIS-UCS2-H` **404 no-store**
- [#853](https://github.com/IsaiahCalvo/Walkthu/issues/853): lazy live; 1280 px remains
- [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817): already closed (master-only READY)

[#1011](https://github.com/IsaiahCalvo/Walkthu/issues/1011) stays filed; no new Whisper data.

Heap sampler (`walkthu-heap-274`) still running at **1,202 s**: heap **9.43 MB**, DOM **959**, listeners **811**, documents **12**, net **51**. Flat vs t8 (9.42 MB / 965). t8→this peek heap **+8,940 B**, DOM **−6**. Harvest ~23:40 UTC.

## Leftover project `walkthrough`

Repo `vercel.json` still:

```json
"git": { "deploymentEnabled": { "**": false, "master": true } }
```

`master: true` still lets Git enqueue a production deploy; Ignore Build then **CANCELED**. Latest leftover deploy `dpl_2aeV9mjruKrsr9uGdmpAFZwQdfmX` (`errorLink` = Vercel ignored-build-step docs). Project `live: false`. Dashboard git integration still creates records for **non-master** `qa-evidence` pushes too.

Current `origin/master` `f930af27` has **0** leftover deploys (sha filter). Latest listed leftover on `master` is still `d16d60b2` (`dpl_87pKu7EDDjSw2rfi9K3575BMZeuc`).

| SHA | Branch | State | Deployment |
| --- | --- | --- | --- |
| `d16d60b2` | master | **CANCELED** | `dpl_87pKu7EDDjSw2rfi9K3575BMZeuc` (latest listed master leftover) |
| `704c8f79` | qa-evidence (watch-274) | **CANCELED** | `dpl_2aeV9mjruKrsr9uGdmpAFZwQdfmX` (latest) |
| `71378d34` | qa-evidence (watch-273) | **CANCELED** | `dpl_4cCRLu9RuPayxmjZSSKLCXz4ssk2` |
| `17be1fa6` | qa-evidence (watch-272) | **CANCELED** | `dpl_8TVbzNzv2WvDSmZF2XqukjKsu4pF` |
| `67eecd3f` | qa-evidence (watch-271) | **CANCELED** | `dpl_7ZmK5rFCADCsLXBr9gskjiACT993` |
| `09221e23` | qa-evidence (watch-266) | **CANCELED** | `dpl_8Fv4R5yGy8KaazbLzob5v9CaGrtX` |
| `956bcf95` | master | last **READY** | `dpl_9HR2R9jGftck1px9YR9BVKFhgRQe` |

Watch-267 / 268 / 269 / 270 still not listed (Vercel coalesced). Last READY is still **`956bcf95`** (old Walkthru-on-Vercel). Do **not** close #763.

## Nightly `walkthu-nightly`

- Latest READY: master `f930af27` (`dpl_8jqjNfTmb2KqxNm6fvMw3shN4kgo`)
- `qa-evidence` still **BLOCKED** (latest listed BLOCKED `3f70044f` / `dpl_96FTobZn1joRZcf6b7CEihM6r5wn`). #817 stays closed.

Raw: `watch-275-vercel.json`
