# Watch window 3, cycle 2 — web test / jsdom time (#783)

`origin/master` still `e2712a0f`. Nightly still **0** deployments for that SHA. #811 still open (draft, 04:41). Nothing in #759–#839 to close.

Probe: remasure `npx vitest run` in `apps/web` (include `src/**/*.test.ts(x)`). JSON report. Microbench of 5 node files vs 5 jsdom files, three repeats.

## Full suite

| | Pass 1 (notes) | This run |
| --- | ---: | ---: |
| Wall | **277.3 s** | **208.6 s** |
| Files | 714 | 714 (716 on disk; 2 scripts not in include) |
| Tests | 4,179 | 4,179 (4,177 pass, **2 fail**) |
| jsdom pragma files | — | **304** |
| default node files | — | 403 |
| explicit node pragma | — | 7 |

Per-file isolate time (`endTime - startTime`):

| Env | Files | Median | p90 | Max |
| --- | ---: | ---: | ---: | --- |
| jsdom | 304 | **178 ms** | 442 ms | 2,077 ms (`pdf-renderer-geometry.test.tsx`) |
| node (default) | 403 | **7.5 ms** | 109 ms | 28,494 ms (`annotation-mutation-postgres.test.ts`) |
| node pragma | 7 | 3.3 ms | 190 ms | 258 ms |

jsdom files cost about **170 ms extra each** vs a typical node file. They run in parallel, so wall is not 304 × 170 ms. The slowest **node** file is a 28 s postgres test, not jsdom.

## Microbench (5 files × 3)

| | Median wall |
| --- | ---: |
| 5 node files | **1.68 s** |
| 5 jsdom files | **4.13 s** |
| delta | **+2.45 s** (~0.5 s extra per jsdom file in a cold-ish batch) |

Default `environment` is already `node`. The tax is the 304 `@vitest-environment jsdom` pragmas plus `isolate: true` (Vitest default).

Two failures in `send-to-plot-menu-item.test.tsx`: `expect.any(Blob)` vs a real `Blob`. Not an architecture finding. Do not close #783.

Raw: `watch-22-summary.json`, `watch-22-micro.json`.
