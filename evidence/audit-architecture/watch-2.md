# Watch cycle 2 — start 30-minute idle Home heap

`origin/master` still `ea1562ff`. No product commit since cycle 1. No #759–#821 fix to re-measure.

Nightly READY: `qa-evidence` `75961e30` (mobile-audit captures), not master. #817 still open.

Open PRs against master: #811 (Home like Survey) last updated 04:41, not merged. #732 (phone layout) updated 04:56 — unrelated.

## Probe

Headless Chrome + puppeteer-core against `http://127.0.0.1:4173/` (`vite preview` of `apps/web/dist` at `40c870b8`). Idle Home. No sign-in. Sample every 2 minutes for 30 minutes.

**T+0s** (2026-12-07T05:01:04Z):

| | |
| --- | ---: |
| JS heap used (puppeteer) | 4,034,236 B (**4.0 MiB**) |
| JS heap total | 7,077,888 B |
| `performance.memory.usedJSHeapSize` | 5,708,391 B |
| DOM nodes (CDP) | 307 |
| JS event listeners | 178 |
| Network requests so far | 16 |
| `/api/_page-data/bootstrap` | 1 |
| Failed requests | 0 |

Sampler PID is still running until ~05:31. Full JSONL lands in the next cycle’s evidence. No issue filed from T0 alone — 4 MiB on a signed-out Home is expected after loading the 547 KiB first-party bundle.
