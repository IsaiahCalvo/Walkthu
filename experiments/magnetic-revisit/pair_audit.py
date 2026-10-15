"""Offline sparse-label feature diagnostic, never an online candidate score.

Selection deliberately uses held-out labels AFTER immutable window generation.
It must not feed selection, outcomes or thresholds back into the detector. This
is a conditional audit of comparable labelled feature pairs, not independent
trials, emitted-candidate recall, position accuracy or an online enrollment test.
"""
from dataclasses import dataclass
from collections import Counter
import math

from detector import Config, Window


@dataclass(frozen=True)
class ObservedWindow:
    window: Window
    receipt_s: float
    radio_ids: frozenset[str]
    status: str
    candidate_old_window_id: str | None = None


def _label(a, b, near_m, far_m):
    if a.floor is None or b.floor is None:
        return "unknown_floor"
    if a.floor != b.floor:
        return "conflicting"
    coordinates = (a.x, a.y, b.x, b.y)
    if any(v is None or not math.isfinite(v) for v in coordinates):
        return "unknown_position"
    distance = math.hypot(a.x-b.x, a.y-b.y)
    if distance <= near_m:
        return "compatible"
    return "conflicting" if distance >= far_m else "indeterminate"


def _information(window, config):
    values = window.magnitudes_ut
    if len(values) != config.window_samples or any(not math.isfinite(v) or v < 0 for v in values):
        return False
    mean = math.fsum(v / len(values) for v in values)
    std = math.hypot(*(v-mean for v in values)) / math.sqrt(len(values))
    return math.isfinite(std) and std >= config.min_std_ut and max(values)-min(values) >= config.min_span_ut


def audit_windows(observations, references, config=Config(), tolerance_s=1.0,
                  near_m=3.0, far_m=8.0, radio_jaccard=0.5):
    """Return only counts/limits; never serialize labels, IDs or raw features.

    References expose .t/.x/.y/.floor. Windows are first generated causally with
    frozen parameters; this offline audit selects their receipt-time endpoints
    near sparse labels. Each label chooses its nearest endpoint independently,
    ties by window ID. If labels choose the same window, only the closest label
    survives (then earlier time/input index). No alternate window search follows.
    """
    if not (all(math.isfinite(v) for v in (tolerance_s, near_m, far_m, radio_jaccard))
            and tolerance_s >= 0 and 0 <= near_m < far_m and 0 <= radio_jaccard <= 1):
        raise ValueError("Invalid audit thresholds")
    observations, references = tuple(observations), tuple(references)
    by_id = {}
    for obs in observations:
        if not isinstance(obs, ObservedWindow) or not math.isfinite(obs.receipt_s):
            raise ValueError("Expected ObservedWindow with finite receipt endpoint")
        if not isinstance(obs.radio_ids, frozenset):
            raise ValueError("radio_ids must be immutable frozenset")
        if obs.window.window_id in by_id:
            raise ValueError("Window IDs must be unique per recording")
        by_id[obs.window.window_id] = obs
    if any(not math.isfinite(ref.t) for ref in references):
        raise ValueError("Reference times must be finite")

    # Per-reference nearest emission, then deterministic duplicate-window removal.
    chosen, endpoint_matches = [], 0
    for index, ref in enumerate(references):
        options = [(abs(obs.receipt_s-ref.t), obs.window.window_id, obs)
                   for obs in observations if abs(obs.receipt_s-ref.t) <= tolerance_s]
        if options:
            endpoint_matches += 1
            distance, window_id, obs = min(options, key=lambda row: row[:2])
            chosen.append((distance, ref.t, index, window_id, obs, ref))
    selected = {}
    for row in sorted(chosen, key=lambda row: row[:4]):
        selected.setdefault(row[3], (row[4], row[5]))
    ordered = sorted(selected.values(), key=lambda row: (row[0].receipt_s, row[0].window.window_id))
    counts, gate_counts, exclusions = Counter(), Counter(), Counter()
    feature_compatible_misses = radio_rejected_compatible = 0
    candidate_coverage = Counter()

    def has_reference(t):
        return any(abs(t-ref.t) <= tolerance_s for ref in references)

    for obs in observations:
        if obs.status != "candidate":
            continue
        candidate_coverage["candidate_windows"] += 1
        current_near = has_reference(obs.receipt_s)
        old = by_id.get(obs.candidate_old_window_id)
        prior_near = old is not None and has_reference(old.receipt_s)
        candidate_coverage["current_endpoint_near_reference"] += int(current_near)
        candidate_coverage["prior_endpoint_near_reference"] += int(prior_near)
        candidate_coverage["both_endpoints_near_reference"] += int(current_near and prior_near)
        candidate_coverage["prior_metadata_missing"] += int(old is None)

    for current_index, (current, current_ref) in enumerate(ordered):
        for prior, prior_ref in ordered[:current_index]:
            if current.receipt_s-prior.receipt_s < config.min_separation_s:
                exclusions["receipt_endpoint_separation"] += 1
                continue
            # Match the detector's whole-window separation in its feature clock.
            same_provenance = current.window.provenance == prior.window.provenance
            if same_provenance and prior.window.end_s > current.window.start_s-config.min_separation_s:
                exclusions["feature_window_separation_or_clock_order"] += 1
                continue
            label = _label(current_ref, prior_ref, near_m, far_m)
            if not same_provenance:
                feature = "abstain_provenance"
            elif not (_information(current.window, config) and _information(prior.window, config)):
                feature = "abstain_low_information"
            else:
                rmse = math.hypot(*(a-b for a,b in zip(current.window.magnitudes_ut,
                                                      prior.window.magnitudes_ut))) / math.sqrt(config.window_samples)
                feature = "pass" if rmse <= config.max_rmse_ut else "reject"
            counts[f"{label}:{feature}"] += 1
            if label == "compatible" and feature != "pass":
                feature_compatible_misses += 1
            if feature == "pass":
                a, b = current.radio_ids, prior.radio_ids
                gate = "unavailable" if not a or not b else (
                    "pass" if len(a & b)/len(a | b) >= radio_jaccard else "reject")
                gate_counts[f"{label}:{gate}"] += 1
                if label == "compatible" and gate == "reject":
                    radio_rejected_compatible += 1
    return {
        "evidence_class": "offline_reference_selected_pairwise_feature_diagnostic",
        "emitted_windows": len(observations), "reference_labels": len(references),
        "labels_with_nearby_emission": endpoint_matches,
        "unique_selected_windows": len(ordered),
        "duplicate_window_label_assignments_removed": len(chosen)-len(ordered),
        "eligible_prior_pairs": sum(counts.values()),
        "excluded_pair_counts": dict(exclusions),
        "truth_like_label_by_magnetic_threshold": dict(counts),
        "magnetic_pass_by_radio_gate": dict(gate_counts),
        "compatible_pairs_missed_or_abstained_by_magnetic_threshold": feature_compatible_misses,
        "compatible_magnetic_pass_pairs_rejected_by_radio": radio_rejected_compatible,
        "emitted_candidate_endpoint_reference_coverage": dict(candidate_coverage),
        "limits": ["Reference-selected offline feature comparison; no feedback to online detector",
                   "All selected prior pairs tested; no index eviction, ambiguity or enrollment reproduction",
                   "Sparse labels within tolerance approximate endpoints, never dense truth",
                   "Pairs share windows and are correlated, not independent trials",
                   "Compatible is spatially compatible, not proof of same route or unique place",
                   "No emitted-candidate recall, positioning accuracy or calibrated probability",
                   "No time warping, reversal or walking-speed invariance"],
    }
