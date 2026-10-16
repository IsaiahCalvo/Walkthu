# Frozen magnetic speed/reversal experiment

Pre-data protocol, 2026-10-16. Original implementation is MIT licensed; the
immutable original candidate implementation remains in `../magnetic-revisit`.
The input archive is the already-local IPIN 2025 Track 3 organizer CC BY 4.0
archive, SHA256 `120049c79f0e75bb8de5cb01ce50e299b7b0c29e5b75bad7d88655bd167f2d77`.
Credit Joaquín Torres-Sospedra et al., DOI 10.5281/zenodo.17087349.
No downloads, private data, native collection or phone publication changes.

## Candidate fixed before replay

Reuse the baseline's validation, native-clock downsampling, 16-sample windows,
4-sample stride, 0.5 s cadence, max 1.5 s gap, min 30 s whole-window separation,
min 1 uT population standard deviation and 3 uT span, and 1,024-window history.
Query before enrollment; identical provenance required. Multiple non-overlapping
prior matching episodes abstain, as before. No current/future enrollment.

Compare the original forward fixed-index RMSE with a separate bounded dynamic
time-warp candidate. Evaluate both forward and reversed prior windows. A
Sakoe-Chiba band radius 4 samples limits each alignment to at most 124 visited
cells per direction for 16x16 input. Cost is the sum of squared absolute-uT
differences along an endpoint-to-endpoint monotone path, with diagonal,
horizontal and vertical steps. Choose the minimum-sum path; break equal sums
by shorter path. Report sqrt(sum/path length). No mean/scale normalization,
learned calibration, label fitting or probability interpretation. Threshold
is unchanged at <=1.5 uT. Ties between forward/reverse choose forward.
Early abandon only if the minimum reachable row sum exceeds 1.5^2 * 31, a
conservative maximum-path bound; failed comparisons are not scored as matches.
This tolerates bounded local warps, not arbitrary speed or whole-route changes.

A reverse path's current endpoint corresponds to the OLD START sample, not old
end. Preserve that exact event/native/receipt identity. Optional radio context
uses trailing 5 receipt seconds, strongest 12 >= -85 dBm and Jaccard >=0.5,
as before. Context at reverse anchor is collected at that earlier event,
not reconstructed using future scans. Keep at most 4,096 sample contexts and
1,024 window anchor pairs; evicted context is explicitly unavailable.

## Replay and budgets

Replay both complete existing public trials 03/04, fresh state at the first
explicit fix TIME ONLY; exclude every earlier observation including Wi-Fi.
Never pass reference positions/floors to a detector. Retain unchanged receipt
order, source native epochs, raw timestamp/frame/calibration provenance; no
cross-clock fit or native sorting. Source calibration epoch remains unreported.
Run baseline and new candidate independently on exactly the same retained rows.
Limit EACH trial subprocess to 120 wall seconds. If it times out, retain the
failure and run BOTH methods on the predeclared first 600 receipt seconds after
that same fix, without threshold changes. This fallback boundary is fixed now,
not chosen from candidate outcomes. Preserve exact counts, hashes, runtime and
all failures. No data-dependent retuning.

Only after candidate generation, use the existing independent sparse endpoint
scorer: within +/-1 s at both endpoints; same-floor distance <=3 m compatible,
>=8 m or differing floor conflicting; missing labels UNKNOWN. No interpolation.
No dense-label recall/false-positive or position-accuracy claims. No automatic
fix, registration or pose update API. Same-environment visits are correlated.

## Held-out authored controls

Before public replay run authored, independently generated signatures with
forward, local speed warp, reverse approach, constant, offset calibration,
gap, excessive warp, and repeated episodes. Preserve a spatially distinct
identical magnetic+radio signature false-match control: the detector cannot
separate it; independent synthetic truth must report conflict. Require causal
prefix invariance, no enrollment leakage, raw-clock/frame identity, bounded
history, calibration change and invalid clock abstention. Save failed assertions
and diagnose implementation errors without silently changing frozen thresholds.
Software fixtures do not qualify physical carry/heading or any device.
