# Optional 320-pixel camera output

The public 160-pixel replay had fewer than the unchanged 24-feature geometry
minimum. The existing 320-pixel replay had enough features. This change exposes
an opt-in output grid to the actual camera pipeline and its local consumer; it
is not evidence of accurate native capture or a usable building trajectory.

`observation160-v1` remains the default. `geometry320-v1` selects 320×240 output
with its own exact pixel-transform identity. The renderer, local DTO, held source,
consumer model and summary UV mapping must agree; no point or model is silently
rescaled. Native intrinsics, camera axes, acquisition clock and frame identity
remain unknown. A separately supplied developer model is still not calibration.
The existing cadence, feature cap and geometric acceptance gates are unchanged.
No UI/default selection, stable lab publication, QR or inbox change is made here.

The summary decoder accepts only the two known output grids with exact UV
mapping. Independent source review found that simply widening this admission
would let a recording change grids inside one pixel-frame epoch. The decoder now
holds the accepted grid until a new legitimate capture epoch. Rejected data does
not replace the last valid grid. Sequential regressions cover both cases.

## Actual checks

Source baseline is the isolated integration of main `87bd5657` (root merge
`265ed171`); all runtime evidence is scoped to the exact manifests beside it.
No new owner walk, private trace, source image, reference trajectory or customer
file is used. Mock GL supplies authored pixels; analytical scenes are authored.

- `node75`: **75/75 actual Node tests pass**, full Bash8.54s, supervisor7.824s.
  Includes the seven new profile tests, existing20 consumer,31 camera pipeline,
  nine lifecycle and eight local-port tests. New controls execute real FAST/LK
  and the actual internal bootstrap/PnP at320, reject an incompatible160 model,
  preserve row flipping and withdraw on live dimension changes. All251 source/
  tool pins held; Node group absent; OOM deltas zero.
- `targeted-v1`, stages1–4: **29/29 ownership/composition Node tests pass**,
  **87/87 shared camera/phone adapter tests pass**, shared `tsc --noEmit` and
  consumer declaration typecheck pass. All357 pins held and groups absent.
  Whole Bash26.45s/tool2 is deliberately preserved: stage5 incorrectly invoked
  ESLint from a root without its config. This is not an aggregate pass. The
  repository's shared `lint` script is exactly `tsc -p tsconfig.json --noEmit`,
  already executed successfully in stage3; no ESLint rule or assertion was
  dropped and no duplicate test run is claimed.
- Whitespace checks pass. Independent source-only audit records the decoder
  finding and corrected source; it does not claim tests or native execution.

The Node75 sampled process-group RSS peak was117,030,912B. Targeted peak was
394,489,856B under its512MiB Node-group guard. Python combined high water and
outer Bash identity were not measured and remain unknown; these are best-effort
samples, not a continuous all-process memory proof. Installed dependencies were
reused read-only through an owned temporary symlink, then unlinked; Vite config/
cache outputs live under the separate `/tmp` evidence directory. These runs do
not independently hash every transitive installed dependency or execute React,
Metro, GL/native code or a physical camera.

## Next executable integration

Merge with the actual160 lab gauge mount (`83e7d54d` on main). Deliberately select
320 only for the optional geometry path, provide a matching explicitly
uncalibrated developer model, regenerate the frontend source declaration
including `readback-profile.js`, and rerun combined recorder/camera tests and a
real iOS Metro export. Audit the bundled ORB/OpenCV notices before publishing a
compatible lab update at the existing QR. A source declaration is not native
runtime attestation. Real public tracking/recovery qualification remains separate.
