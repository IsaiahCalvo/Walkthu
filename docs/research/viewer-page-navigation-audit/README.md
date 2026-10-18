# Newer page jumps supersede delayed live transforms

Audit and implementation base: `bb18ad7c9615bf12eee370819535f636970df6a5`.
Actual qualification at source `eb3c68c0`: the old leaf reproduces the specific
late-assertion regression (inner test exit 1, expected wrapper exit 0; full Bash
5.791 s), the new leaf passes all 9 focused cases (5.898 s), and both changed files
pass scoped lint (9.247 s). Full inputs, receipts, logs and initial preparation
quoting failure are retained in [results/actual-v1](results/actual-v1).
The source/tool pins held before and after all phases, observed epochs/groups
were absent and OOM deltas were zero. Final integrated verification remains a
separate root task.

The Link exit closure restores its saved canvas by calling `setTransform(saved)`
followed by `applyLiveTransform(saved)`. The latter schedules a React state sync
800 ms later. A newer rail page jump calls `setTransform(newer)`, which previously
left that pending callback alive. When the callback eventually runs, it can
overwrite the newer page jump with the old saved view. The source ordering is a
concrete correctness bug; attribution of the H7 screenshot to this race remains
unproven because that failed attempt did not log lifecycle pointer/viewport
geometry or navigation timestamps.

The authoritative setter now cancels any pending live-sync timer before updating
state. The ordinary delayed callback already clears its own timer reference
before calling that setter, so valid delayed synchronization still works. The
800 ms delay and every geometry, tracking, clock and quality policy are unchanged.
No viewer-shell, floor-rail, page-link, estimator or capture module is edited.

Three new public-hook regressions complement the six existing focused cases:

- Reproduce the real Link restore call order, complete a newer page jump before
  the old deadline, then verify React state, the live transform ref and rendered
  DOM retain the newer view after the old callback would fire. Its late assertion
  has an explicit message so a baseline RED cannot be confused with setup errors
  or a truncated source frame.
- Verify an authoritative functional update survives the old deadline and a
  subsequent live gesture still commits at the original 800 ms boundary.
- Verify unmount cancels outstanding synchronization work.

The actual focused count is 9 passing tests. Existing ordinary live updates,
hydration, scope changes, readonly tool normalization and persistence contracts
remain exercised. These authored controls establish no real-camera availability,
phone timing, walking direction, floor accuracy or tracking precision.

## Bounded qualification using the existing runner pattern

The preparation/supervisor/memory helper are reused from the previously qualified
carry-heading display checks. Only the new owned leaf, focused file, baseline
source path, unique assertion message, 9-case expectation and new output namespace
change. Preparation retains the actual ancestor config chain discovered in the
earlier preserved startup failures. The same declared 1,030-source closure is
materialized from this isolated worktree's own Git commit; no original worktree
or dependency body is edited. New copied source is capped at 32 MiB.

Preparation requires root admission for 128 MiB/20 seconds, CPU 0, a frozen other
lane reservation and the 1 GiB floor inside the strict 15 GiB engineering bound.
It records exact source/tool bodies, immutable dependency alias and a separately
materialized audit-base leaf. Remaining installed transitives retain the stated
prior broad body-audit scope; no new whole-install attestation is claimed.

Root admitted and observed the specific old-leaf RED, all 9 new-leaf cases and
scoped lint of the two changed source files under the exact frozen plan
`fecba55be38d1675f5cc012d0e732b514a9645279e76b7f722de55ef9a81e342`.
All 1,523 declared source/tool pins held. Observed peak combined RSS was
352,264,192 bytes for RED, 360,300,544 bytes for GREEN and 312,303,616 bytes for
lint; measurements are best effort rather than continuous guarantees.
Focused phases retain 1 GiB/45-second work/60-second whole bounds; lint retains
512 MiB with the same timing, one CPU, bounded output/cache, source pre/post
guards, conservative cgroup accounting, OOM deltas and observed epoch/group
cleanup. Vitest's installed `--configLoader runner` avoids a temporary config
write through the alias into original dependencies. All failed attempts remain
failed; no startup/import failure qualifies as the intended regression.

Root must separately run final integrated types and the unchanged application
verification. The failed H7 attempt still has six confirmable samples but no
three-fix registration or projection proof. A subsequent real-browser regression
should use actual Sheet 2 → Link → Done → Sheet 1 clicks, prove the Page 1 rectangle
and indicator, and retain Page 1 after the old timer deadline. Pointer checks must
also require viewport intersection and a real picker hit test. Waiting for a
fixed delay alone neither proves successful navigation nor establishes causality.
