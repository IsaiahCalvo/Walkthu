# Public frontend absence after the first new numerical pose

The original-product replay now produces one genuine camera-gauge pose at read
215, then withdraws it at read 216 because the frontend supplies no current
features. A bounded metadata and source audit can infer the frontend branch at
216: `insufficient-consistent-tracks`. This is an exclusion argument against the
exact historical sources, **not a directly recorded reason or a new pixel replay**.
The actual retained count, forward/backward failures and physical cause remain
unobserved. Historical reports that those diagnostics were unrecorded remain true.

## Recorded evidence and source chain

The unchanged public nominal journal is SHA256
`d05a707210c9e692593b4539492cbfcb2746fc887befa5c9a7032b26a8834ec6`.
The audit verifies the first 218 records' fixed context, source ordinals, provided
virtual calibration join, strictly increasing authored receipt points, null native
and capture authority and exact local-port/input feature arrays. It reads no
images, uses no numerical packages and exports no IDs, pixels, coordinates or poses.

| Read | Recorded port state | Recorded current features | Same transformed-pixel hash as preceding read |
| --- | --- | --- | --- |
| 213 | observed | 51 | false |
| 214 | observed | 51 | false |
| 215 | observed | 51 | false |
| 216 | unknown | 0 | false |
| 217 | seeded | 0 | false |

The actual generating execution plan is SHA256
`5bf8f83af42fa2aeae4e1232a4e626b4799db3eb5c29ee24cc0f3e2e5dd2820d`;
the admitted runtime input plan is
`94e780fdf512f8db59897da185948acdd90da7e36a49b29ca1f2f368da7a30fc`.
The audit verifies selected actual source bodies against the generating plan,
before and after. Full paths, sizes, realpaths and SHA256 values are in
[audit-plan.json](audit-plan.json).

Follow the actual command, rather than trusting the inherited `driver_path`
declaration alone: `runtime/commands.py` executes `H/driver.mjs` at line 203, which
is the long601 driver. That driver constructs one tracker and one port per case,
accepts exactly one frontend input per source read, and resets them only in its
case-final `finally`. It persists `input`, backend `output`, `providedSource` and
the flattened `localPort`; it omits the frontend result and adapter diagnostics.

Verified Git bodies:

| Source | Exact Git revision | Source SHA256 prefix (full value in audit plan) |
| --- | --- | --- |
| [tracker.js](https://github.com/IsaiahCalvo/Walkthu/blob/bfee8c80258a7cc7cecba0570ebf7b3cdd13ce42/experiments/visual-features/tracker.js) | `bfee8c80258a7cc7cecba0570ebf7b3cdd13ce42` | `7b474021b23abf49` |
| [feature-observations.js](https://github.com/IsaiahCalvo/Walkthu/blob/11a9605e001e55054dcd0bb638326e2b628671ed/experiments/visual-features/feature-observations.js) | `11a9605e001e55054dcd0bb638326e2b628671ed` | `90a3c603238e6496` |
| [local-feature-port.cjs](https://github.com/IsaiahCalvo/Walkthu/blob/20870f077857e007c310f4c1158460bdd9e57da6/experiments/ordinal-monocular-public-replay/resolution320/local-feature-port.cjs) | `20870f077857e007c310f4c1158460bdd9e57da6` | `8e62bf3efd5d4348` |
| [long601 driver and producer](https://github.com/IsaiahCalvo/Walkthu/tree/7ef276fe853686507e594f0bec0c29bc07130c32/experiments/ordinal-monocular-public-replay/streaming320/long601) | `7ef276fe853686507e594f0bec0c29bc07130c32` | driver `0b185eaccd7f1f86`; producer `5cc9f4120e659e95` |

## Why the branch can be inferred

`FeatureObservationAdapter` returns `observed` only after a genuine frontend
`tracked` result. Therefore recorded `observed` at 215 implies that tracker
`previous` was populated with its 51 retained points. Conversely, adapter `seeded`
at 217 requires frontend `seeded`, which the tracker emits only in its
`!this.previous` branch. The context remains unchanged and there is no intervening
driver reset. Therefore the frontend cleared `previous` during 216; an
adapter-only rejection of a still-tracked result cannot explain the next seed.

The remaining exclusions use the exact source contracts:

- Driver checks, fixed packet length and its typed-array construction rule out
  invalid identity, dimensions, format, pixel buffer, callback and clock contracts.
- The verified authored 50 ms receipt sequence rules out rollback, unknown receipt
  values and a gap over the unchanged 250 ms gate. Other clocks and native IDs
  are null; duplicate native identity cannot trigger.
- Different recorded transformed-pixel hashes rule out repeated grayscale here.
  The pinned producer emits equal R/G/B channels from its gray raster with constant
  alpha. The pinned JSFeat grayscale coefficients sum to 16384, and its integer
  conversion preserves that gray value exactly. Thus this particular RGBA
  representation is an injective encoding of the gray image. No pixels were read
  to establish this source-specific fact; it is not a claim for arbitrary color.
- `previous` exists after 215, so insufficient seed features cannot be the failure
  at 216. Among the remaining source branches, only
  `insufficient-consistent-tracks` clears it before the seed at 217.

At that branch, the unchanged predicate is fewer than eight retained tracks or
retained ratio below .5. With 51 preceding points, the inferred upper bound is
25 retained tracks. This is a bound inferred from control flow, not a recovered
measurement. It cannot distinguish forward LK failures, backward LK failures,
border departures or the forward/backward residual gate. Blur, texture, lighting,
source motion, physical walking and phone performance remain unknown.

Relevant source locations are tracker lines 32–38 (clear/failure), 77–85 (early
failure gates), 92–113 (repeated pixels and seeding), 124–137 (tracking filters and
loss); adapter lines 168–178 and 209 (state mapping); producer lines 48–49
(gray-channel replication); JSFeat lines 695–721 (integer grayscale conversion).

## Actual bounded audit and prepared observer

Exact audit plan
`d3382f8dd55c2abd650a3631e67825ab88f0fd6ce7b948081bca3080a0c6226e`
passes in 0.313263 seconds with 14,024,704 bytes peak process RSS, CPU 4, all twelve
pins held before/after and unchanged OOM counters. The admitted limits were
64 MiB, 30 seconds and 256 KiB output; no children or numerical execution occurred.
Full raw memory accounting and source/metadata receipts are in [results](results).

The new experimental observer is source-prepared, not runtime-qualified. It
records frontend state/reason and the five existing quality fields before the
port flattens them. A subclass delegates `super.accept(input)` exactly once,
records the actual adapter's state/reason/input reason/reset reasons and
retired/observation counts, then returns the same original result object. It
never copies tracks, IDs, coordinates, pixels or poses into diagnostics. The
original journal-writing statements and all arithmetic, branches, input clocks,
thresholds and source ordering remain unchanged.

Source derivation is reversible to the exact original driver. Preparation passes
in 0.024123 seconds, 11,141,120 bytes RSS, CPU 4 and 8,593 bytes output, OOM0.
The generated module was not imported. Syntax, actual numerical execution and
full original-journal output parity are **UNRUN**. Bounded synchronous diagnostic
writes add latency; any write/join/cap failure must abort qualification rather
than fabricate a successful original result. Source inversion alone cannot prove
runtime non-interference.

## Next executable task

Freeze and admit a separate frontend diagnostic replay of the **same** public
601/fresh 301/empty/frozen inputs, same frame-zero start, producer, dimensions,
pixel transform, calibration, frontend settings and source receipts. Use the
original generating backend to isolate the observational change and require all
905 original journal rows to remain deep-exact with the existing sealed files,
plus the independent fresh 301 causal prefix and all negatives. Only then compare
the new direct frontend/adapter diagnostics at 216/217 with this inference.

The prepared observer caps individual records at 2 KiB, the extra journal at
1 MiB and total records at 905. The future owner must pin the complete actual
JS/Python/package/tool/image closure and source aliases, validate syntax and
observer failure controls, preserve all source clocks and run under a fresh
joint resource admission. The historical original image/feature/geometry replay
took 114.78 seconds; that is a forecast input, not authorization or a measurement
of the observer. No image decode, reference solver or replay ran in this lane.

Do not reinterpret this branch as permission to reuse an old pose, resurrect IDs,
skip unknown inputs or relax consistency gates. Any later frontend improvement
must qualify genuine current observations under separately versioned source.
H10 camera-to-viewer qualification and final application verification remain
independent work.
