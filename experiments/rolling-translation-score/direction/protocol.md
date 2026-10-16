# Prospective causal displacement-chord direction diagnostic

This method is frozen BEFORE any real direction output is computed. It is not
blind: the same10s development data/GT was already read for translation scoring.
Root prescribed500ms lookback and50mm minimum estimated+reference chords; no
threshold is chosen or changed using direction results. Compare exactly the same
sealed rolling168/historical163/JS125 methods and all201 source query denominators.
Report all available coverage plus fixed common33..157(all3) and33..195(original)
windows; never treat errors over eligible chords as accuracy over unavailable walk.

The causal provider-frame helper takes positions and their exact source clock/
epoch/frame/world/profile/instance scope only, NEVER phone yaw/quaternion, GT or
person walking heading. At each accepted current query, target the fixed source
lookback currentNs−500,000,000. Use the latest ALREADY accepted source sample at
or before that cutoff, with no estimated-pose interpolation and no future sample.
Record actual sampled interval, which can exceed500ms by one camera interval
(backward sample hold), rather than claim exact500ms physical acquisition age.
Uninterrupted source indices and strict increasing exact int64ns required;
source gap>100ms(two nominal20Hz camera periods), index gap, rollback, owner/
epoch change or loss after any accepted pose retires this helper until a new
explicit helper instance. No silent registration recovery. Startup unavailable
states and insufficient500ms history stay unknown. Bounded64-point history;
unexpected rate exhaustion fails closed. No source→host mapping or freshness,
body carry, gravity/up or two-fix plan-registration qualification is inferred.

Estimated chord norm<0.050m yields causal unknown;>=0.050m gives a conditional
3D provider-frame translation unit vector. Reference length is NEVER a causal
output gate. Separately, post-seal angle scoring requires both raw source-endpoint
reference matches via the same closed immediate<=20ms GT brackets and reference
chord norm>=0.050m. Reference-small, missing brackets/anchor and estimated-small
are separate abstention counts; report estimated-direction/reference-small
cases explicitly, not as successful direction accuracy. No bridge over missing
or retired poses. Existing fixed first-candidate33 SE3 orientation/translation,
scale1, no later orientation/yaw/trajectory fit. Reference interpolation is only
independent assessment at the exact two sampled query endpoints, never a causal
estimator/direction input. 3D chord angle is not horizontal/person heading.

Ten authored controls cover known axes/reversal,90deg basis rotation, stationary/
small chords, exact50mm,500ms history/backward hold, future-prefix invariance,
gaps/rollback, epoch/loss retirement, bounds and reference-only assessment gating.
Controls run before real direction rows/GT access. Exact scoring/math/plan sources
and same16 sealed input byte identities before/after. Pythonstdlib only, CPU1
briefly shared with parent's full gate;170s execution/180s inclusive inner bound
plus185s outer cleanup watchdog. No estimator/native/JS/WASM/backend/images or
subprocess inside assessment. Mandatory terminalstdout actual post-write wall;
receipt time is a lower bound. Only aggregate angle degrees/counts/hash evidence
published; raw directions/poses/clocks/GT/alignments remain external and not Git.
No heldout, live/device/walking/carry/wholebuilding qualification or app promotion.
