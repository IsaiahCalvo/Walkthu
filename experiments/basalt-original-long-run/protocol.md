# Original Basalt frontend over the fixed first601 cameras

Freeze before execution/outputs. Methods are (1) original licensed compiled
Basalt normalized-patch affine frontend and (2) canonical unchanged JSfeat.
Each gets precisely the same room1 first601 chronologicalcam0 images at original
source cadence (~30s), fresh first101 prefix, empty first1 and frozen first2.
Eight independent cases,1410 requested source queries. Basalt executes first,
then JSfeat. No prefix/event selection, no GT read, no source dataset acquisition.
This is a known development interval previously seen by other frontend research,
not a holdout, phone carry trial, measured walking heading or physical accuracy.

Use sealed native frontend7d12b31d +actual659bc07e lifecycle WASM/6f126650 host;
no compile, optimizations, asset rebuild or app modification.16 actual optimizer
attempts (original config index7→15, all other original bytes unchanged). Exact
provided DS calibration320×240 anisotropic pixel-center INTER_AREA map, supplied
IMU vectors already corrected by author therefore backend affine identity once.
The two frontends see byte-identical pixels/raw IMU/source ns; compare digests per
case. Full native six-coefficient affine/zero-ID state retained externally; only
its original translation observations enter the existing mono backend ABI. This
is not a claim that the ABI accepts six coefficients or a stereo camera pair.

Provider is exact b175548 rolling-four-mature-sets-v1 leaf. Positive30current,
30persistent,.05bbox +8 exact landmark-host identities across all3 transitions
(last4 mature sets), complete solver/owner/clock/observer guards unchanged.
Explicit unmeasured-model/configured-gravity assumption retained, never hardware
qualification. Full solver nonconvergence/insufficient graph abstains before
candidate and latches loss after candidate. No automatic recovery/new world,
registration reset or lowering gates. Continue diagnostic ingestion after leaf
loss; actual invalid source poisons backend and is retired without ABI reentry.
Source-fatal missing tails remain missing, not invented poses.

Two fresh101 causal checks compare ALL rows including source clocks, consumed
watermarks, IMU/IDs/full affines/graph/solver/candidate/pose. Only actual host
receipt/emission clock fieldnames are excluded. Require full601 denominator in
nominal and full101 in prefix, including tails beyond the compared101.
Empty/frozen actual negatives must reject source exactly once, zero candidate,
no poisoned ABI reentry. Scope/rollback/equal-target/missing-lineage/gap negatives
are meaningful authored leaf controls (no claim that real camera/SDK produced
those faults); previous actual native startup/affine48-packet proof is retained.

Freeze before run all own files/imported scripts/policy/build receipts and known
runtime/cache pins. Actual pre/post guards include selected native dynamic closure,
module/host/calibration/config, CSVs and tools. Do not rehash whole archive. Each
source PNG digest is measured before/after its decode and logged externally;
exact independently checked CSV prefix defines selection. Raw image files are
never copied toGit. Normalized row data, pose/IMU/coordinates and complete exact
pre-call ABI tapes stay in a fresh external directory only; Git publishes small
counts/reasons/first-loss support+solver metadata, receipts and opaque hashes.

One900s inclusive whole bound,880s through execution,20s for final source guards/
cleanup/publication (not strict scheduling guarantee). Nominal case ≤300s,
prefix≤120s, empty/frozen≤35s, each also bounded by remaining execution window.
No case retry, deadline reset or case reduction on result. Partial failure keeps
all8 denominators and pending/failed states. RLIMIT_FSIZE32MiB per file,1MiB row,
512MiB aggregate,512MiB free reserve checked before cases and after. Monitored
aggregate caps are not filesystem quotas. One native process +producer+Node at
most in a case, one-frame ACK before producer decode, inherited single CPU2or3
only after explicit owner release. Other core/memory work recorded; no latency
900/1000/250ms, real-time or Android delivery transfer from offline Node calls.

Before public run:15 Node authored controls +3 Python exact denominator/prefix
controls under finite120s (no GT/data/estimator). Controls must pass; mechanical
failures are preserved and corrected without changing math/gates/counts/defaults.
Final command is printed by freeze.py with caller-pinned plan and native build
receipt. No raw/public execution until the coordinated core is released.
