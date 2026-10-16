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

The source and four authored controls are UNRUN at this checkpoint. Next small
check after CPU coordination:

```sh
python3 -m unittest discover -s experiments/basalt-iteration-budget -p 'test_*.py' -v
```

Exact runtime-input preparation (fresh external path; no sensor data or engine):

```sh
python3 experiments/basalt-iteration-budget/configuration.py --output /tmp/walkthu-basalt-iteration-budget/FRESH_UUID
```

## Predeclared future comparison, not authorized/executed here

Use baseline canonical frontend ONLY to isolate the budget from replenishment.
Reuse the chronological first301 room1 frames (about15s, selected from the
already declared prefix, not from GT) with identical320x240 INTER_AREA/providedDS
pixel-center calibration and exact original pairedIMU-through-first-later. Run
fresh original8 vs variant16 instances plus empty1/frozen2 per configuration.
All6 cases/608 source queries are fixed before any new GT or iteration trial.

Runtime must use the actual existing long-case input API and strict provider
leaf, with per-case configuration hash/index/budget recorded independently;
never mix world/session state between configurations. No baseline pose reuse,
hidden resume or later-anchor fitting. Compare actual convergence, reject counts,
graph/candidate/loss counts, source/consumed clocks and resource cost. All current
positions remain raw external diagnostic data; no claimed metric phone accuracy.
Unlike causal-prefix equality, poses may legitimately differ under this explicit
optimizer parameter. No arbitrary tolerance or gate will be changed to agree.

A separate bounded orchestrator/source freeze is still needed before numerical
execution. Propose600s whole/590execution on one coordinated CPU, prefix<=180s
per configuration and negatives<=30s each, no automatic retry; original90/60/15
timeouts remain as failed capacity evidence. This is an offline experiment,
not a relaxation of browser900/1000/250ms live responsiveness gates. Parent's
native-envelope and O3 lanes remain independent; no combined parameter change.
No further replay or toolchain/source acquisition is part of this checkpoint.
