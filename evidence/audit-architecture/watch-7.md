# Watch cycle 7 — leftover Vercel `walkthrough` still fires

`origin/master` still `e2712a0f`. Nightly still has no deployment for that SHA (~1.5 h). #811 unchanged.

## Probe: Vercel project `walkthrough` (#763)

Live app is Cloudflare Pages. This leftover project still receives GitHub events.

Master production: last listed is `ea1562ff` **CANCELED** (Ignore Build). `sha=e2712a0f` returns **no** deployment.

qa-evidence (this morning):

| Created | SHA | State |
| --- | --- | --- |
| 06:21 UTC | `92b020d3` (watch-6 notes) | CANCELED |
| ~06:00 | `6494cbe0` | BLOCKED |
| 05:40 UTC | `ebbbea20` (watch-4) | CANCELED |

Comment: https://github.com/IsaiahCalvo/Walkthu/issues/763#issuecomment-7474091219

## Dist still on `40c870b8`

- `embedpdf/pdfium.wasm` 4,626,775 B (#764)
- `pdf.worker.min.mjs` 1,046,214 B (#812)

No new issue.
