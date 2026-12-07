# Watch cycle 4 — 30-minute idle Home heap finished

`origin/master` still `e2712a0f`. No new product commit. #811 still open.

## Nightly (#817)

~40 minutes after `e2712a0f` merged: Vercel `walkthu-nightly` still has **no** deployment for that SHA. Newest `branch=master` READY is `ea1562ff`. Latest READY overall is `qa-evidence` `75961e30`. Comment on [#817](https://github.com/IsaiahCalvo/Walkthu/issues/817#issuecomment-7472984433).

## Idle Home heap (complete)

Headless Chrome, `http://127.0.0.1:4173/` (`vite preview` of `40c870b8` dist). No sign-in. Sample every 2 minutes for 30 minutes. 15 rows.

| elapsed | JS heap used | DOM nodes | listeners | req / bootstrap / fail |
| ---: | ---: | ---: | ---: | ---: |
| 1 s | 4,034,236 | 307 | 178 | 16 / 1 / 0 |
| 2 min | 3,360,964 | 126 | 172 | 16 / 1 / 0 |
| 14 min | 3,369,520 | 126 | 172 | 16 / 1 / 0 |
| 30 min | 3,378,060 | 126 | 172 | 16 / 1 / 0 |

Post-GC slope: **+17,096 B in 28 min ≈ 611 B/min**. Layout/style counts never moved after T0. Signed-out Home does not poll. Not a leak. No issue.

Raw: `heap-idle-home.jsonl`.
