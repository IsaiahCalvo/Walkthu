# Shared Android camera–IMU binding leaf — source checkpoint

`packages/shared/src/indoor/android-camera-imu-binding.ts` implements the [primary-source contract](android-camera-imu-binding.md) as a pure synchronous function. No native producer, barrel export, existing module or application file is changed. This snapshot is **not executed**: authored tests, TypeScript checks and runtime integration await root's separate CPU lease. No hardware or capture result follows from this source checkpoint.

`deriveCameraImuBinding(snapshot, current)` takes bounded plain data plus an independently supplied active-owner scope. The scope includes session/camera/optical/frame/sensor-registration epochs, exact native image nanoseconds and an observation ordinal. The result independently reports device→camera rotation, camera position relative to the primary gyro, each selected sensor's device-axis position, common API clock family and the full camera→accelerometer-centred-body operation. Unknown components remain null while other supported components remain useful. A top-level `candidate` means at least one conditional metadata component exists, not complete calibration or estimator eligibility.

The full transform requires the exact current primary-gyro registration binding with explicit device/OEM evidence, non-composite physical sensor provenance, static device/camera context and both complete same-registration placement batches observed by the current callback boundary. Neither default sensor identity, similar names, unsupported `getId()==0`, `getId()==-1`, a zero translation, nor a `PRIMARY_CAMERA`/`UNDEFINED` origin satisfies that join. The pure function checks evidence identifiers and scope consistency; it does not authenticate an OEM document or attest the installed native producer. `sourceQualifiedHardware` and `estimatorAdmission` are always false.

Camera quaternions use `(x,y,z,w)` and the documented device→camera operation. Accepted unit-roundoff is normalized only in the derived rotation; raw values stay unchanged. Placement stores its raw 12-float matrix and per-type AdditionalInfo serials. Location indices3/7/11 are converted mm→m; the placement rotation is validated but **never applied to already Android-device-axis SensorEvent vectors or biases**. For the selected accelerometer-centred body, the inverse rotation and camera-origin translation follow the explicit formula in the research contract. Reflections, malformed rigid rotations, bad quaternions and finite-input arithmetic overflow fail without returning nonfinite JSON.

`experimentalPrior` is separate: only an explicitly labelled declaration can populate it, it is never selected automatically, and it cannot fill source-derived rotation/translation/full-transform unknowns. Common `elapsedRealtimeNanos` API family does not infer sensor support, synchronized acquisition, zero offset/error, a midpoint exposure model or a JS/session/host mapping. Physical error bounds, native qualification, position and walking heading remain null.

The reader copies a fixed whitelist through property descriptors, rejects recognized accessors and sparse/accessor arrays, bounds16 AdditionalInfo frames and64 payload values, and ignores unrelated cyclic extras. Every returned structure owns frozen copies. The function retains no state and calls no engine, platform, storage, network or clock API. Current-owner mismatch blocks reuse instead of restoring a saved live binding; the producer must invalidate its epochs on rebind, sensor replacement or placement/optical changes. AdditionalInfo has no source acquisition timestamp: only its actual copied callback ordinal/receipt are retained, without backdating metadata availability.

Optional raw names/vendor/getId and evidence references are local caller-supplied metadata, not an export policy. Prefer opaque recording-local registration/optical slots at the native boundary; do not start exporting hardware descriptors through JS/journals merely because the type accepts them. A serial in this contract is the AdditionalInfo frame serial, not a device serial. The current frozen producer remains unchanged and may keep physical identifiers internal and unavailable fields null.

## Authored controls, unrun

The new Vitest file has31 authored cases (27 direct tests plus four owner-scope parameter cases) covering the ten research rejection cases and mathematical direction/origin checks: 90° quaternion inversion, sign equivalence, mm→m locations, retained raw rounding, explicit primary-gyro versus selected-sensor join, unchanged vectors under nonidentity placement, per-component unknowns, complete/current batch requirements, callback ordering, wrong physical/composite/dynamic sensors, exact ns scope joins, declared priors, invalid/reflected/overflowing inputs, bounded/getter-safe reads and frozen owned copies. These are authored metadata tests, not a numerical backend stub or phone calibration proof. No old assertions or test inventory is edited.

After root integrates into the checkout with its existing dependencies, propose one serial **60-second cumulative** lease, retaining per-command exit/logs and source hashes before/after:

```sh
# Working directory: packages/shared (its config includes src/**/*.test.ts).
node ../../node_modules/vitest/vitest.mjs run --config vitest.config.ts src/indoor/android-camera-imu-binding.test.ts --maxWorkers 1
# Working directory: repository root.
node node_modules/typescript/bin/tsc --noEmit --strict --skipLibCheck --target ES2017 --module ESNext --moduleResolution Bundler packages/shared/src/indoor/android-camera-imu-binding.ts
```

Run under the already reviewed owned-process supervisor with one60s deadline and cleanup/publication reserve, not two fresh60s timeouts. The narrow ES2017 source check avoids introducing another shared-barrel bigint-literal incompatibility. If dependency resolution in an isolated worktree needs the existing cached dependency binding, record it explicitly; no install or lockfile change is proposed. Root can export the leaf separately after integration. No check command above has been executed at this checkpoint.

The scoped MIT license covers only the new original implementation and its test. Framework/CameraX bodies remain external under their Apache-2.0 terms, pinned and linked in the research document; none is redistributed by this leaf.
