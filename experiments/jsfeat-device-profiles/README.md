# Source-cadence actual JSfeat profiles into original Basalt

Five frozen public regression cases use the first1,201 original camera samples
at actual source cadence:160x120,320x240,512x384 nominal;320x240 empty/frozen
controls use the first121. Canonical frontend/config stay unchanged. Authored
512x512 explicitly fails canonical maxHeight480; the original native calibration
supports512x512 independently. No sixth public candidate is run.

A Python decoder holds one source image and sends one transformed gray8 frame
through a private framed pipe. JS runs the real tracker/identity adapter, appends
external current observations, then ACKs software ingestion before the next
image can be decoded. There is no decoded raster staging or capture provenance.
Raw source-ns text remains separate from synthetic replayms and actual backend
raw-popped IMU ns. Native wrapper input declares dimensions explicitly and applies
exact known pixel-center K transforms. Calibration is dataset-only.

Existing tools, no installation:

```sh
/workspace/scratch/rgbd-odometry-venv/bin/python -m unittest discover -s experiments/jsfeat-device-profiles -p 'test_*.py'
node --test experiments/jsfeat-device-profiles/test_frontend.mjs
```

The source freeze precedes new profile outputs. Do not silently refreeze after
seeing outcomes. `run.py build` is one serial <=180s wrapper-only compile after
explicit incremental/OpenVINS queue release and independent pre-run review.
`run.py run` enforces shared240s frontend and240s native budgets,128MiB new disk,
32MiB child-file caps, fresh receipts/history and all five failure denominators.
The exact original independent scorer opens truth after all five successful
candidate exits; first-emitted-origin only, past<=20ms, no fit or reanchoring.
No gate/latch/recovery policy changes or native/phone qualification result.

Only code, derived aggregate counts/hashes and authored controls enter Git.
Public images, feature/pose/reference rows, binary and logs remain external.
New wrappers are MIT; JSfeat/Basalt/dependencies retain original notices and
TUM-VI retains its reviewed CC BY4.0 grant/attribution. Local native dependency
closure remains undistributed, with no app or phone release.
