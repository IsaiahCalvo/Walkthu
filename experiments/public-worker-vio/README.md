Source preparation for a fixed first40 public TUM-VI room1 pixel→canonical JSfeat→real persistent Worker/Basalt WASM integration and independent first20 causal comparison, plus empty1/frozen2 controls. No outputs yet.

The only approved source metadata inspection is in source-feasibility.json. It found18–20 IMU signal records per20Hz frame, requiring an explicit v2 capacity. Existing v1 wire semantics remain16 records/32KiB; `.v2` explicitly selects new kinds and64/128KiB under512KiB wholeframe cap. No truncation or native qualification.

See protocol.md for exact integer q2 BOX/K mapping, provided offline calibration/IMU affine identity, raw int64 clocks, declared first-later source availability, one-flight producer ACK and no-truth policy. All pixels/features/poses/sensor packets stay external. No numerical/runtime stage is authorized by this source checkpoint.

Future source-reviewed/root-leased CLI: `python3 experiments/public-worker-vio/lease.py controls FREEZE_SHA256` (20s whole), then only if the stage passes `python3 experiments/public-worker-vio/lease.py browser FREEZE_SHA256` (120s whole for all63). Fixed caps include source/artifact guards and cleanup reserves; no retries or per-case budget resets. Run only from the pinned isolated checkout. No dependencies are installed, native code changed or new WASM compiled.

The first actual attempt is now preserved FAILED in results/first-1b1b0f19; a separate authorized post-result exact20-pair comparison passed. See negative-retirement-plan.md for the SOURCE-only no-ABI-after-poison fix and next proposed `negative-controls` (4 tests/20s) then `negative-browser` (empty1+frozen2/60s). Both remain UNRUN; no nominal/prefix rerun is authorized. No calibration/timing/gate relaxation.
