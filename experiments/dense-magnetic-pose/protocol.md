# Frozen source eligibility and conditional scoring protocol

2026-10-16, before acquisition or inspection of any new pose labels.

## Source eligibility

Use only anonymous first-party sources. Website/repository/source metadata
fetches are capped at 2 MB each and are not sensor acquisition. A software
repository license alone does not authorize separate dataset measurements.
Acquire a recording only with an affirmative data grant permitting commercial
reuse (for example CC BY 4.0/CC0), with no conflicting first-party or archive
restriction. Noncommercial, research-only, missing, ambiguous or contradictory
rights => INELIGIBLE/UNKNOWN, no sensor acquisition. Inspect accompanying archive
notices before performance scoring; HAPT's contradictory archive terms are a
precedent. No model/weight adoption, account tokens, vendor outreach, paid tool,
customer data, native build or new walk.

Data must include calibrated magnetic observations with units/native timestamps,
and dense independently measured pose timestamps/metric frame—not the magnetic
method's own predicted positions or device yaw as walking truth. Record actual
clock registration, frame/calibration/carry metadata and provenance limits.
Camera+IMU reference is source-correlated and only conditional reference,
not independent metrology; disclose this instead of silently calling it truth.
Magnetic units, clock mapping or calibration unknown => abstain pending source
clarification. Dense positions without floor identity cannot qualify floors.

## Bounded conditional acquisition

Choose the lexicographically first recording in an explicit official held-out
/test partition that fits 250,000,000 bytes total NEW sensor download and
1,000,000,000 bytes extraction. If no official split, predeclare the first
lexicographic recording as an untouched pilot, not an independent benchmark.
Read source/schema/docs before data rows, never choose a recording by results.
No Google Drive account or tokens. Enforce byte/extraction/path/count caps,
check source/publisher checksum if available and always record observed SHA256.
All raw signals, poses, images and identifiers stay outside Git and messages.
Archive restrictions stop sensor evaluation, preserving the conflict evidence.

## Conditional causal replay/scoring (only if eligible)

Import the already frozen SpeedReversalCandidate, thresholds unchanged:
16 samples, cadence0.5 s, stride4, gap1.5 s, separation30 s, std>=1 uT,
span>=3 uT, DTW band4/maxRMS1.5 uT, forward/reverse, history1024,
multiple past episodes abstain. Preserve native raw clock text/frame/calibration,
unknown receipt clocks and no calibration invention. No coordinates/floors into
detector; current query precedes enrollment. No mandatory pre-walk enrollment.

Partition an untouched recording causally at its TIME midpoint. First half
can enroll but is not scored. Second half verifies against eligible first-half
windows; suppress second-half enrollment by a separate frozen-history wrapper.
Warmup/window segmentation is continuous, no future samples, no threshold fitting.
For diagnostics run ordinary continually learning mode separately; do not
confound its different enrollment with frozen first-half verification.

Scoring occurs after generation and uses nearest-past pose within 0.1 s at BOTH
actual matched anchors; reverse current END pairs old START. No interpolation,
future truth or global trajectory alignment. Same declared metric frame:
<=3 m compatible, >=8 m conflicting, between indeterminate; missing invalid
clock/frame/pose => unknown. Without independent floor labels, distinguish only
3D Euclidean compatibility and do not claim floor classification. Retain raw
reference clock and published mapping provenance, unknown mapping error.

Report emitted/abstained/ambiguous/unscorable denominators, candidate conflict
counts and conditional fraction among scored pairs, plus enrollment/verification
coverage. These are correlated window-pair diagnostics from one recording,
not independent trials, recall, calibrated confidence or cross-device accuracy.
No location/floor/registration correction API. Per replay cap120 wall seconds;
if exceeded, retain failure and stop rather than selecting a favorable prefix.
Authored independent controls must preserve identical-signature false matches,
reverse anchor identity, causal prefix, no verification enrollment and sparse/
clock/frame unknowns. Save failures and next executable task durably.
