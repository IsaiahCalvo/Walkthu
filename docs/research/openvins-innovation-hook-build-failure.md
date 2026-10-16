# Hooked OpenVINS build admission failure

All five actual commands succeeded: patched updater 42.845514s, observer 22.502094s,
driver 63.912588s, fresh library link 0.639290s and executable link 1.834262s. The
full Eigen observer and driver compiled and linked, but the whole stage FAILED
dependency admission. Loader, six option smokes, eight malformed-parser controls
and all public capture remain unexecuted. No position/observability qualification.

The failure was `Missing/duplicate emitted dependencies` on the first GCC updater
record: 1455 prerequisite occurrences, 1429 unique paths, 26 repeated occurrences.
GCC legitimately repeats some re-included Eigen/OpenVINS/OpenCV headers. The other
records similarly contain 25/28/11/26 repeated occurrences. There is exactly one
output rule in each actual record. A Make prerequisite list may repeat a path;
the parser incorrectly equated such repetition with an invalid dependency record.
No source fix or native retry was performed in this actual stage.

Inner receipt lower bound 142.056066s, mandatory postwrite terminal and independent
whole final postwrite 144.307430s are preserved. All tracked process groups are
absent. Original native failed history 1508.860450s remains, plus this 144.307430s
actual build; 155.692570s of this separately declared original 300s method remains
for a possible separately source-reviewed post-only continuation, with no compiler
repeat or budget reset. No continuation is executed or qualified by this report.

A dedicated 3999-input before ledger exists. Failure occurred before even the first
record's per-input audit, so there is no completed actual-dependency audit or post
input ledger. Cheap current path metadata classifies all emitted prerequisites
into existing exact/lexically normalized original keys, reviewed overlay/new
outputs, or approved 205-runtime link identities; this is not a current full byte
rehash or historical alias-chain proof. Unknown contents are not waived.

The five freshly compiled artifact hashes/ELF headers, seven unchanged overlay
file hashes, exact raw dependency-record hashes/counts and original failure are
published additively. Raw binaries/objects, compiler logs and full runtime ledgers
stay external. Post-only admission must preserve every prerequisite occurrence,
audit every normalized/canonical input against its actual recorded before basis,
recheck exact artifacts/source/depfile identities before any loader invocation,
and retain new current before/after evidence and all original failures.
