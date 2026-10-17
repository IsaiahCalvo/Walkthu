# Fixed cross-component ablation: original SE2 features × existing support12

Actual sealed feature305 PASS/tool0/full Bash5.71s. **14/201 conditional camera
poses132–145**, source span649,852,772ns, with187 other nominal reads lacking a
current pose. Original SE2×canonical24 yielded one pose132. This is a brief
camera-only availability improvement, not sustained tracking, physical accuracy
or a replacement for the existing stronger full-VIO public result.

No image decode, frontend/module/GT execution or new numerical change. Uses
EXACT existing `ordinal-monocular-low-support/tracker.mjs` and `pnp.mjs`; exact
source inverse and all original12-control pins pass before this freeze. Those
controls are inherited, not rerun. New adapter reconstructs every sealed source,
feature, clock, frame and K input byte-exact; new geometry declaration stays separate
from unchanged frontend processing. All133 unaffected canonical outputs0–132
remain exact after held protocol/support metadata normalization. Full fresh101
feature+geometry causal outputs are exact; empty/frozen produce0poses.

At133,23 mapped points have7 cells/area.38564,23 inliers, median reprojection.18543px
and converged refinement3 iterations. It creates3 tentative births; independent
current PnP134 precedes their actual third-view verification/insertion. Six total
independently verified points enter the map by138. At146,20 mapped/33 current
features occupy5 cells<the existing6, with area.20129 and worldshape.02286 passing
their existing gates. Geometry exits before design/refinement; that veto is an
engineering policy, not proof the pose is unobservable. No change to that policy.

The known coherent repeated-constellation false association can pass both12/24
and next-frame consistency. The12 poses labeled below canonical support do not
claim a parallel canonical replay; the actual canonical owner is already lost133.
No lower-support profile enters the app/default. Keep all raw poses/affines external.

Exact command:

```
python -B experiments/basalt-feature-to-ordinal/low12/observe.py cross 01b86ce39a9dd719c503d7e5b57652c13180fa89232d7fb61e1a8208917305a8
```

All51 source/tool/journal pins hold pre/post/final; owned groups absent/OOM0.
Sampled owned peak146,903,040B. Full Bash argv/time/ancestor identity and safe
results are retained. Image/compiled-header/device qualification stays inherited
or unknown; no binaries/images/raw coordinates are redistributed.

Next executable: preserve this ablation, reuse the mature full-VIO worker where
capture supports its clock/model contract, and qualify any separately proposed
multi-frame map-birth composition on these exact sealed features. Do not sweep
coverage thresholds against the failed146 or promote this brief result to MVP.
