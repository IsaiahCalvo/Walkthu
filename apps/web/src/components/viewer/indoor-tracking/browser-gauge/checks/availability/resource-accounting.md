# Fresh boundary check accounting (source only; UNRUN)

The historical `runtime-check.py`, `availability-focused-check.py` and
`availability-lint-check.py`, their old manifests, and all results are preserved.
The new `boundary-*-check.py` runners require fresh `boundary-*-plan.json` files;
those manifests have not been generated or admitted. Their source and the shared
`memory_accounting.py` helper must be included in the new exact source pins.

Every admission and ongoing sample uses exactly:
`anon + shmem + kernel + file_dirty + file_writeback + unevictable`.
Double counting dirty/protected pages is intentionally conservative. No cache is
subtracted. Required fields must exist and all observed values must be
nonnegative. Raw `memory.current` and every original `memory.stat` field remain
in the full before/latest/maximum-accounted snapshots; all fields also retain
sampled minima/maxima. This is bounded evidence, not a full time series. Separate
current/stat file reads are explicitly not an atomic kernel snapshot. The
potentially reclaimable nonshmem file cache estimate is informational and
unguaranteed; these runners never reclaim, delete or promise any cache.

Admission reserves own maximum RSS plus the explicit future other reservation
and a mandatory 1 GiB inside the 15 GiB ceiling. Ongoing and final samples retain
the future other reservation and 1 GiB floor, while actual owned process RSS
(including the outer runner) stays separately capped. Numerical/lint bounds stay
512 MiB, 60 s whole / 45 s work; focused Vitest stays 1 GiB, 90 s whole / 75 s work.
CPU1, output limits, source pre/post checks, three OOM counters, process-group
cleanup and disk floors remain. Exception cleanup also retires owned children.
Numerical output must report all 16 authored controls passed, with no failures;
focused output must report the exact 3 files / 13 controls from its fresh plan.

`memory_accounting.test.py` contains seven authored snapshot controls, all UNRUN.
The next fresh admission must qualify these pure helper cases before trusting
the new resource runner. Then run numerical16, focused13, targeted lint and the
full web nonincremental noEmit sequentially. A final unchanged default
`verify:lint` on the integrated product tree remains required. Full web types
need a separately admitted resource budget; Vitest transpilation is not a type
check. No numerical/receipt/quality thresholds changed in this runner commit.

The new runners explicitly select the default gate's qualified cached Node
22.23.3 executable at
`/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node`.
No version command or tool hash was run during the source-only hold. Fresh
plans must pin its real executable and independently record its actual version,
alongside the exact TypeScript tool identity for the later web noEmit check.
