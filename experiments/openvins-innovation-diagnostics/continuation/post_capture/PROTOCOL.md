# Fixed GT-free capture after separate postchecks

This new admission adapter leaves every original source file, seed, numerical
processor, gate, six-case order and prior result unchanged. It reuses the
immutable `gt_free_capture.py` main, staging, causal raw-bracket validation,
replay helper and diagnostics processor. It changes only admission/verification
call sites and adds receipt provenance in memory. The original failed build
receipt is retained with its actual status. The separate postchecks status is
`accepted-current-hook-artifact-postchecks`, never a fabricated successful
original build receipt.

The stdlib-only `capture_bootstrap.py` starts the invocation clock before other
imports, durably creates the single hook-capture attempt marker, verifies the
immutable original bootstrap bytes, then uses its verified cached-source loader
with the external expected new freeze and source acceptance. No project helper
executes before admission. Direct adapter/test entry refuses execution. A prior
capture marker, including an orphan, prevents retry.

Four authored small-metadata certificate controls run inside the same original
90-second preflight before sensor access. They are currently UNRUN. The original
actual 21 Python / authored C++ / 18 continuation controls remain required.
Root's explicit acceptance of the saved actual compiled/consumed-closure/loader/
six-smoke/eight-reject postcheck evidence is a separate exact pinned binding;
this does not claim another independent formal audit. The adapter verifies the
immutable original failure, post receipt, mandatory inner post-write stdout,
tracked outer receipt/durable terminal/final post-write observation, cumulative
187.853919813/300-second charge and no-child states. It rechecks the 3,999-input
ledger, 1,699 current raw dependencies, exact five artifacts and emitted records
before capture and at the final bookend. Historical extra alias chains stay
unknown. No compiler or old-cache mutation is allowed.

The method is unchanged: 1080 seconds inclusive (90 admission/controls; 180 shared
input-provenance stage; 600 native batch, each case at most100; 120 processing,
each at most18; 90 final bookends). Fixed cases are .25/.5/1 guessed focal fractions,
each frozen then online-refined; first601 camera0 inputs, 401 warmup and200 suffix.
All six are retained with failed native/diagnostic statuses and denominators.
No reference K, GT, pose labels, scorer, fit, scale or seed selection is accessed.
The archive checksum and exact603 selected TAR bodies are reconciled in the
original single staging allowance. First-after-target raw IMU availability stays
separate from derived interpolation, target time and unknown host-session mapping.

The observer's original64MiB stream,512KiB line,601-camera,2048-update and bounded
matrix/feature limits remain; total derivatives<=1GiB, native streams<=128MiB,
summary<=16MiB. Local conditional rank/NIS is diagnostic, with no global
observability certificate or metric-provider admission. Failed candidates cannot
recover through the diagnostic processor. `completed-diagnostics` means the fixed
experiment completed; `all_native_commands_succeeded` and failure counters remain
separate. No source/seed/math/gate changes or retries after data admission.

After exact source acceptance, create ONE fresh external release from the false
example, binding the freeze, source ACK, existing actual controls and root actual
postcheck acceptance. Invocation (pinned interpreter, single-thread environment):

```
/usr/bin/timeout --signal=TERM --kill-after=2s 1085s \
/workspace/scratch/rgbd-odometry-venv/bin/python \
experiments/openvins-innovation-diagnostics/continuation/post_capture/capture_bootstrap.py \
--freeze-sha256 EXACT_NEW_FREEZE \
--binding /workspace/scratch/openvins-innovation-external/hook-post-capture-release.json \
--binding-sha256 EXACT_FRESH_RELEASE_HASH --execute
```

This command requires a tracked outer whole clock, mandatory inner post-write
stdout and final outer post-write observation, source/tool identities and actual
descendant/group cleanup. The tracked outer includes guards and cleanup within
1080 seconds; 1085s TERM+2KILL is only a last-resort watchdog, not extra accepted
budget. Any cap or unknown cleanup remains failed/unknown. Public native capture
has NOT run under this adapter; root's separate CPU release is still required.
