# Provided-reference full-window labels (source policy)

This separate stdlib adapter enables a **cross-modal provided-trajectory
benchmark** using the already-cached NCLT 2012-01-08 data. It does not change the
previous exact-join evaluator or its historical failure/unknown results.

Source: official NCLT paper §4/5.5/6/7 and official `read_ground_truth.py`.
The published position graph uses lidar/RTK/odometry; no magnetic sequence score
or magnetic place descriptor is specified as a graph input. Odometry shares
inertial hardware and dense poses are interpolated. Thus the labels are distinct
from our magnetic features, but instrument independence and physical truth are
not certified. See `../../docs/research/learned-revisit-label-source-review.md`.

## Fixed policy before any actual replay

- Exactly the cached 2012-01-08 session and original frozen first-time-half
  magnetic matcher/configuration. No new session, downloaded input, learned
  threshold, offset fit, seed choice or source clock conversion.
- Public signal/pose replay is **not yet run**. The only current runtime uses
  tiny authored values and temporary authored CSV files, not public pose rows.
- `seal_predictions` accepts bounded metadata only: actual retained training
  windows (at most 1,024) and every complete held-out query (at most 4,096).
  Training ends at/before the original midpoint; queries start strictly after.
  Crossing windows are a separate explicit count. All candidate, no-match,
  ambiguous, low-information and invalid complete windows remain in the query
  denominator. The API cannot check a caller that dishonestly omits queries;
  the future replay harness must reconcile the count with the actual generator.
- A match must name the frozen training window, satisfy unchanged whole-window
  30-second separation, and preserve forward old-END/reverse old-START anchors.
  No held-out enrollment is permitted. Labels are opened only after a sealed
  complete prediction batch and cannot be reused for a different batch.
- Reference CSV has exactly seven fields, integral original UTIME microseconds,
  monotonically increasing rows, no sorting/offset fitting, and the preselected
  measured whole-file SHA256. Caps: 128 MiB, one million rows, 2,048 bytes/line.
  Only first-column time and next three NED body-position fields are parsed.
  No magnetic columns, descriptors or scores are accepted by label construction.
- Reference curve is explicitly the **piecewise-linear provided trajectory**.
  A full-window envelope includes both boundary bracket points and every
  interior point. Any missing bracket, nonfinite position or reference gap
  greater than the existing 100,000 microseconds makes coverage unknown.
  Envelopes conservatively enclose this declared curve, not unobserved physical
  motion, reference error or clock error.
- A query is nominally negative only if its envelope is separated by at least
  the unchanged **8 metres** from **every** eligible enrolled-window envelope.
  Unknown training coverage blocks the negative label. An envelope that comes
  closer is simply not established as negative, not automatically a true revisit.
  All negative-query abstentions stay in the denominator.
- Covariance-node correspondence is a separate named official-nearest
  approximation with lower/upper/selected row IDs, exact times and signed delta.
  Tie goes to past; out-of-range/gapped/nonfinite brackets stay unknown. An
  actual exact row is named exact only when timestamps are identical.
  Reported covariance shape/diagonal quality is never treated as positive-
  semidefinite proof, a confidence region or a guaranteed physical error bound.
- Published aggregates may report a conditional false-candidate fraction on
  these reference-defined negatives. Population FPR, absolute physical-negative
  truth, hardware/phone qualification and automatic-fix authority remain absent.

## Next real cached integration (held until root releases runtime)

Use one bounded 300-second whole attempt with the original cached inputs and
unchanged first-half matcher; no download or new subject. Save all per-window
metadata/feature/pose intermediates externally. Generate every prediction before
opening the reference file; reconcile all held-out window/status denominators
against `emit_windows`/`Index`, including the original reverse anchor rule.
Then use this adapter to build nominal negative envelopes, record covariance
correspondence quality separately, and publish only aggregate counts and file
identities. Preserve the old 40/40 dense proxy result and 0/1,297 exact tier
unchanged. Any timeout/unknown coverage remains a failure/unknown, not a smaller
favorable subset. This future integration is not claimed by the authored tests.

NCLT: Carlevaris-Bianco, Ushani, Eustice (2016), DOI10.1177/0278364915614638,
https://robots.engin.umich.edu/nclt/ . Dataset ODbL1.0, contents DbCL1.0. No raw
or derived coordinate database is committed. Complete transformation code is
this module plus the original `../nclt-magnetic-reference` generation methods;
see `../nclt-magnetic-reference/DATA-NOTICE.md` for the ODbL4.6(b) method offer.
Original code is MIT, separately from data rights.

## Actual authored checks

The source policy was committed as `b02ae9c` before runtime. All **25 authored
controls passed** on the first attempt; the supervised child exited zero in
2.653108 seconds under a 20-second cap, its process group absent and both Python
source hashes unchanged. These controls include interior-path counterexamples,
boundary brackets, 8-metre and 100-ms boundaries, negative abstention counts,
unknown training coverage, reverse anchors, exact source timestamps, rejected
magnetic CSV shape, covariance limitations and mandatory prediction sealing.
Only tiny authored temporary CSVs were opened. No cached public pose values,
magnetic matcher replay, source-derived negative counts or native/hardware
qualification were executed or inferred from this pass.
