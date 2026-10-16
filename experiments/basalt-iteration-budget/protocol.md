# Single runtime iteration-budget variant, SOURCE ONLY / UNRUN

The sealed quota comparison b74cf7a identifies exact first loss in all3 methods:
optimizer-not-converged after8 numerically valid attempts, despite strong current
FB/count/coverage and prior actual graph lineage. Its whole573.686s attempt
FAILED; missing tails and unknown negatives are not rescued by this proposal.

## Exact source semantics

Provided configSHA3b4d22e20da0f19ada6af656ca29a931f010bd7eb2daf36fbe4b4e9a6b8c2b3d
has `config.vio_max_iterations:7`. Original sqrt_keypoint_vio.cpp1097/1159 both
test `it <= config.vio_max_iterations`; it starts0. Accepted steps incrementit
at1357; rejected steps incrementit and it_rejected at1389. Thus7 permits up to8
attempts;15 permits up to16. A literal16 would permit17 and is not this variant.

Convergence at1359–1364 remains (positive f_diff<1e-6) OR step_norminf<1e-4 after
accepted update. Maximum damping termination remains1392–1396. Budget exhaustion
leaves convergedfalse/terminatedfalse. Original measure calls optimize_and_marg
then publishes the state unconditionally at484–492; it does not certify
convergence. Our unchanged stricter conditional gate still requires real complete
convergence evidence. Combined visual/IMU/bias/prior cost is not a pixel inlier
or observability measure. More accepted steps do not qualify physical health.

## Concrete implementation and invariant

configuration.py accepts ONLY the exact provided original byte hash and replaces
the single config value7→15, preserving every other byte. No runtime compiler or
WASM change: actual observed module922423750adee6b97331ce0b2d20914435a33ccd12cd0d63d0a36c34b001755f
and host8a409cb4771d51ea11e098576ae8dbd0b59d09a8e594d27302de284c1e93e223
remain. No optimizer tolerance, step acceptance, LM damping, source calibration,
noise/bias, FK/FB ratio,30/30/.05,8maturelandmarks/3transitions, source clocks,
loss latch, registration, recovery or product default changes. No source/GT fit.

## Frozen causal comparison: SOURCE ONLY / UNRUN

Four independent cells: canonical baseline with original7/eight attempts,
canonical baseline with15/sixteen attempts, quota60 with original7/eight attempts,
and quota60 with15/sixteen attempts. No legacy80 repeat. Each cell has first201
chronological room1 source images (about10s), a fresh independent first101 prefix,
empty1 and repeated-image2 negatives:16 cases and1220 source queries. This covers
already observed73/140/143 solver losses and prior158 frontend limitation; selection
uses no ground truth. No ground truth is opened in preparation or execution.

The original320x240 INTER_AREA/provided DS pixel-center calibration, corrected
exported IMU coordinate frame/identity calibration affine, exact int64 paired IMU
through the first strictly later sample, fixed source frame, actual observer9224,
strict65-tested provider leaf and retirement adapter remain unchanged. A current
image is decoded only after prior frontend/kernel/raw persistence ACK. Actual
consumption is checked independently from ingestion. Distinct method/config cells
have distinct world/stream epochs and a restart key containing both calibration
and configuration hashes. Nominal and prefix share the declared cell identities.
No state/poses or registration is reused between cases/configurations.

configuration.py accepts only the pinned original bytes; original7 is provided
verbatim. The15 variant differs by only the single decimal slot. Provided config,
calibration exact WASI strings/hashes and maximum attempts are recorded separately.
The mechanical-delta.patch compares new case/producer/supervisor with retained
489de3f files, which are not modified. New scheduler changes are counts, cell
names, explicit config selection/provenance, bounded exact ABI tape and capacity;
there are no estimator/support/identity/convergence gate changes.

Causal parity compares ALL201/101 expected records, including source clocks,
consumption, calibration/config-specific world, graph, solver and candidate/pose.
Only four named actual host emission/receipt timing fields are omitted. Missing
or extra rows fail, including a missing future tail. Between cells only input
source digests are required identical; optimizer outputs can legitimately differ.
All16 denominators are initialized before preflight. Failed, interrupted or
unexecuted states remain explicit. Sticky provider loss never resets within a case.

## Exact incoming ABI tape

Each case produces external-only abi-tape.jsonl. Header format
walkthu-basalt-abi-tape-v1 includes module/host SHA256 and exact calibration.json /
config.json WASI strings with UTF8 hashes. Each zero-based contiguous call row
records the complete actual session.call input AFTER scope/returned-handle assembly
and BEFORE invocation, including create, IMU, camera.source_valid, pump and explicit
finish. A failed persistence prevents that invocation. A recorded call is an
ATTEMPT, not an assertion that it returned successfully. Closure footer records
status, attempted call count and actual host-retirement metadata. Internal
session.dispose ABI work is not a wrapper-issued call and is explicitly separate;
no missing calls are reconstructed. Footer missing after OS kill means incomplete.
No tape or public images/poses/IMU rows go into Git.

Tape caps32MiB/file and1MiB/row; raw output32MiB/file, logs32MiB/file inherited
RLIMIT_FSIZE, Node heap256MiB/module memory512MiB. Tape time is included in total
cost. The original-config tapes are usable by a separately frozen O3 comparator;
config15 tapes are a different algorithm-budget factor, not original-config parity.

## Finite capacity and limits

Proposed execution uses one coordinated CPU2, whole900s including preflight,
posthashes and cleanup, execution alarm890s; per201 case150s, per101 case100s,
each negative35s, capped by remaining whole allowance. These are offline resource
bounds based on measured previous .2–.4s/frame plus cold initialization, not live
latency requirements. They do not relax browser900/1000/250ms responsiveness gates.
No automatic retry or deadline reset. Native-envelope/O3 factors remain separate.

Fresh outputs only under /tmp/walkthu-basalt-iteration-budget-external/UUID;
2GiB available disk reserve checked before each case, aggregate pre-case admission
ceiling768MiB plus at most four32MiB current files and small metadata (<900MiB
bounded attempt output). These are monitored/admission bounds, not filesystem
quotas. No cached input or other-session eviction. Source/runtime hashes before
and after, original failed573.686s/600 and earlier5.106s disk-preflight evidence
remain immutable. No coordinate accuracy, physical phone/walking direction,
carry heading, floor or live implementation qualification follows from this run.

## Next exact commands (NOT RUN; requires CPU handoff)

Authored checks read only config/geometry fixtures and temporary authored JSON:

```sh
python3 -m unittest discover -s experiments/basalt-iteration-budget -p 'test_*.py' -v
node --experimental-strip-types --test experiments/basalt-iteration-budget/contract.test.mjs experiments/basalt-iteration-budget/abi-tape.test.mjs
```

Then, only after the source/focused checks and coordinated resource release:

```sh
timeout --kill-after=5s 900s python3 experiments/basalt-iteration-budget/run.py --plan-sha256 PLAN_SHA256 --output /tmp/walkthu-basalt-iteration-budget-external/FRESH_UUID
```

PLAN_SHA256 is the exact committed plan.json SHA256; FRESH_UUID must not exist.
The actual OS supervisor/source guards and all result states must be retained,
including an outer timeout with unfinished receipt. This source checkpoint is
not a test pass or evidence that any of the1220 queries executed.
