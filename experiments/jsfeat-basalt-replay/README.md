# Actual JSfeat → original Basalt replay

This additive offline lane imports the existing JSfeat tracker and current-ID
adapter unchanged, then sends their current camera0 observations into the actual
original native Basalt estimator. It does not enable a live position provider.

`protocol.md` fixes all transformations, source time semantics, cases and budgets
before public data. `source-pins.json` pins that source and existing external
backend/calibration/scorer. The `results/` directory contains aggregate execution
receipts only. No sensor, feature, pose or reference rows belong in this tree.

Existing environment only, no installation:

```sh
/workspace/scratch/rgbd-odometry-venv/bin/python -m unittest discover -s experiments/jsfeat-basalt-replay -p 'test_*.py'
node --test experiments/jsfeat-basalt-replay/test_frontend.mjs
```

The original pre-data freeze was created with `run.py freeze`. Do not silently
refreeze after viewing data. `run.py build` is a single serial attempt capped at
180 seconds; wait for the exclusive compiler owner to release it. `run.py run`
uses fresh output directories, capped staging and native executions, then calls
the exact pinned independent scorer after all three candidates exit. Existing
external dataset/tools/backend paths are intentionally explicit in the runner.

The frontend's receipt/presentation clocks are synthetic source-replay plumbing.
Raw source nanoseconds remain separate decimal text/BigInt/native int64. Adapter
ingestion is an ordinal, never backend acknowledgement; backend consumed IMU ns
comes from the instrumented original estimator's raw-pop hook. Calibration is
known only for this public dataset. All native-qualified position counts stay0.

New wrapper code is MIT. JSfeat's MIT and OpenCV LK notices remain at
`../visual-features/vendor/`; Basalt and its headers retain their BSD notices.
TUM-VI data is by David Schubert, Thore Goll, Nikolaus Demmel, Vladyslav Usenko,
Jörg Stückler and Daniel Cremers, under CC BY4.0 as reviewed in the original
public-replay lane. The existing native dependency closure is local and
undistributed, with its original license audit; no compiled artifact ships here.
