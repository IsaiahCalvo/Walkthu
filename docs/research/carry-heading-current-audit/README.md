# Preserve current translation while collecting auxiliary observations

Source audit base: `7b429b26c01cf55722dcf79def8380a2cd414b24`.

Actual focused qualification at source `506c1f1a` is complete: all 18 panel tests
PASS (full Bash 14.498 s), and both changed TSX files PASS scoped lint (20.471 s).
The old panel exhibits the intended missing-arrow failure after authored motion.
That RED wrapper remains FAILED because its source-frame matcher encountered
Vitest's ellipsis; root independently confirmed the exact post-motion assertion
before authorizing GREEN. Full logs, frozen inputs, receipts, earlier failures
and this distinction are preserved in [results/actual-v1](results/actual-v1).
Final integrated typechecking/default verification remains a separate root task.

The panel previously replaced its displayed translation result after every
accepted event. The translation leaf intentionally returns
`not-a-provider-position` for unrelated observations. Browser motion delivers
both acceleration and gyroscope status events on each callback, so these useful
signals erased a valid direction between provider positions.

The panel still forwards every accepted event through the unchanged leaf. Only
the explicit unrelated-event result preserves the prior display object. The
leaf handles tracking controls, physical fixes and unavailable VIO/camera/depth
signals before that result; their resets still clear the direction. Invalid
receipt/query time also returns a distinct clearing result. Provider unknowns
still replace the result. Pressure can independently invalidate floor continuity
in the unchanged engine, and the existing snapshot/viewport gate then hides the
arrow. Auxiliary events never renew the original endpoint or its receipt age.

Five new authored panel cases use the real shared engine and movement transform:

- Register with two explicit plan taps and provider positions, then emit further
  provider translation and actual authored browser `devicemotion` callbacks.
  Verify both motion statuses are delivered, the arrow survives, and the exact
  original direction/endpoint object still reaches the viewport transform.
  Continue auxiliary callbacks through the original 1,000 ms boundary, then
  verify expiry without a new provider position.
- Verify fixes, pause, unavailable VIO and an actual provider vertical excursion
  withdraw the arrow despite subsequent auxiliary callbacks.

Existing tests remain in the focused file: actual total 18 cases passed. All
1,524 declared source/tool pins held before and after RED/GREEN/lint; known
observed process epochs and groups were absent and OOM deltas zero. GREEN peak
observed combined RSS was 473,468,928 bytes; lint peak was 368,377,856 bytes.
Observations are best effort, not continuous resource guarantees. No accuracy,
phone timing, physical-up or walking-heading qualification follows from these
synthetic controls.

## Prospective bounded validation

`validation-proposal.json` fixes the intended commands and resource caps. It is
not an executable admission: exact consumed source/dependency/compiler/launcher
pins and current joint resource accounting must be frozen and root reviewed
after the active web typecheck releases its lease. No dependency installation,
old source/cache deletion or edits to canonical/other owned worktrees are
allowed. The new sparse worktree does not yet contain the complete import
closure or dependency aliases.

The focused configuration supports a separately pinned old-panel source file
only for an explicit regression RED run. It transforms that one module's source
while retaining its original module ID, so relative imports and all real
shared-engine/helper code stay identical. That source must be independently
materialized from the audit base, with its exact body/identity pinned before
execution. Run only the new interleaving case on the old panel and require the
specific missing-arrow assertion to fail; a process/config/import failure is
not a successful regression demonstration. Never rewrite the baseline source or
old result. Then run all 18 focused cases with the committed new panel and run
scoped lint. Capture complete command exits, elapsed time, source guards,
bounded memory/output observations, OOM deltas and owner process cleanup.

Prepared `prepare.py` materializes the previously declared 1,030-source closure
(12,798,472 bytes at its prior freeze), plus explicit package/lint configuration,
from this worktree's exact Git commit. It admits at most 32 MiB of declared source
bodies, creates only a new dependency alias, preserves old inputs and freezes
current full source bodies plus complete Vitest/Vite/ESLint/esbuild implementation
scripts, their packages, Node/Python identities and the exact esbuild binary.
Preparation is bounded to 128 MiB/20 seconds and requires a fresh joint grant.
Remaining installed transitives retain the separate historical full-body guard;
this is explicitly a focused closure check, not a new whole-install attestation.

`run.py` executes one phase per invocation with the frozen plan hash, unchanged
one-CPU/45-second work/60-second whole cap, output/cache limits, source/alias
pre/post checks, conservative cgroup accounting, OOM deltas and observed process
epoch/group cleanup. `memory_accounting.py` is copied unchanged from the existing
qualified boundary runner helper. The Vitest command explicitly uses the
installed, source-confirmed `--configLoader runner` option so config compilation
does not write `.vite-temp` through the new alias into old dependencies.
Actual preparation passed after the preserved wrapper/Git/sparse-source failures
and two genuine import startup failures. The inherited source closure omitted
the witness module's tracked three-file tsconfig extends chain; the final freeze
adds that real chain and preserves its compiler settings. No config override or
mocked witness contract was used. Source-copy/freeze v4 passed in 2.981 s full
Bash, with 12,838,742 declared source bytes and 1,524 pins. Preparation self peak
RSS was observed; combined Git-child peak was not independently measured.

Root must freeze the real commit and current other-lane reservation, run a bounded
outer wrapper and independently inspect its exact terminal result:

```sh
/usr/bin/python3.13 -B docs/research/carry-heading-current-audit/prepare.py --execute --expected-head COMMIT --other-growth-bytes BYTES --output-directory NEW_EXTERNAL_DIRECTORY
/usr/bin/python3.13 -B docs/research/carry-heading-current-audit/run.py --execute --plan FROZEN_PLAN --sha256 EXACT_PLAN_SHA256 --phase red --output-directory NEW_EXTERNAL_RED
/usr/bin/python3.13 -B docs/research/carry-heading-current-audit/run.py --execute --plan FROZEN_PLAN --sha256 EXACT_PLAN_SHA256 --phase green --output-directory NEW_EXTERNAL_GREEN
/usr/bin/python3.13 -B docs/research/carry-heading-current-audit/run.py --execute --plan FROZEN_PLAN --sha256 EXACT_PLAN_SHA256 --phase lint --output-directory NEW_EXTERNAL_LINT
```

## Next causal qualification

Reuse the existing public checksummed and sealed 601-query GNU source from
`experiments/native-basalt-carry-heading-qualification-v1`. Replay the production
engine, translation helper and registered movement adapter with a deterministic
auxiliary-event interleaving and compare against the same provider-only prefix.
Require matching provider-event vectors, unknown denominators and original
endpoint clocks. Preserve explicit source-frame/configured-plane assumptions;
no extra reference access, estimator rerun, phone-yaw shortcut or threshold
tuning. This follow-up is separately budgeted and **UNRUN**.
