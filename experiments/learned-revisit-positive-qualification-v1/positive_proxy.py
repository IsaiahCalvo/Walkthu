"""MIT. Fixed postseal NCLT provided-reference proxy; never online evidence."""
from collections import Counter
import math
from coverage import require_decision_seal

POSITIVE_RADIUS_M = 1.0  # Prospective fixed single criterion; no threshold sweep.
NEGATIVE_SEPARATION_M = 8.0  # Existing unchanged historical negative rule.
MAX_CATALOG = 171
MAX_QUERIES = 1374


def bounds(envelope):
    if envelope.status != 'provided-reference-envelope':
        return None
    lower, upper = envelope.lower, envelope.upper
    if (type(lower) is not tuple or type(upper) is not tuple or
            len(lower) != 3 or len(upper) != 3 or
            any(type(v) not in (int, float) or not math.isfinite(v) for v in lower+upper) or
            any(a > b for a, b in zip(lower, upper))):
        return None
    return lower, upper


def pair_category(a, b):
    """Enclose every pair of points of both entire bracketed3D window curves.

    Boxes include outside boundary brackets, so this is conservative: an
    overlapping box does not prove either a revisit or a negative.
    """
    a, b = bounds(a), bounds(b)
    if a is None or b is None:
        return 'unknown-reference-coverage'
    lower_a, upper_a = a; lower_b, upper_b = b
    upper = math.hypot(*(max(abs(lo_a-hi_b), abs(hi_a-lo_b))
                         for lo_a, hi_a, lo_b, hi_b in zip(lower_a, upper_a, lower_b, upper_b)))
    separation = math.hypot(*(max(0, lo_a-hi_b, lo_b-hi_a)
                              for lo_a, hi_a, lo_b, hi_b in zip(lower_a, upper_a, lower_b, upper_b)))
    if not math.isfinite(upper) or not math.isfinite(separation):
        return 'unknown-reference-coverage'
    if upper <= POSITIVE_RADIUS_M:
        return 'provided-reference-positive'
    if separation >= NEGATIVE_SEPARATION_M:
        return 'provided-reference-negative'
    return 'indeterminate-provided-reference'


def audit_catalog(batch, trajectory, labels, sealed):
    """All eligible enrollment windows for ALL queries, after decision seal.

    Uses the exact existing adapter for full-window coverage and source clocks.
    A single fully proven catalog positive establishes a positive query proxy;
    a negative requires complete coverage and separation from EVERY eligible
    window. Unknown other entries never erase a proven positive.
    """
    require_decision_seal(sealed)
    labels.require_seal(batch)
    if (type(trajectory) is not labels.Trajectory or trajectory._batch is not batch or
            len(batch.training) > MAX_CATALOG or len(batch.queries) > MAX_QUERIES or
            len(batch.queries) != len(sealed.rows) or
            labels.MIN_TRAIN_SEPARATION_US != 30_000_000 or
            labels.MAX_REFERENCE_GAP_US != 100_000 or labels.NEGATIVE_DISTANCE_M != 8.0):
        raise ValueError('same-sealed-batch-fixed-source-coverage-policy')
    old = {w.id: trajectory.envelope(w) for w in batch.training}
    query_counts = Counter({k: 0 for k in ('provided-reference-positive', 'provided-reference-negative',
        'indeterminate-provided-reference', 'unknown-reference-coverage', 'no-eligible-training')})
    pair_counts = Counter({k: 0 for k in ('provided-reference-positive', 'provided-reference-negative',
        'indeterminate-provided-reference', 'unknown-reference-coverage')})
    selected_cells, query_cells = Counter(), Counter()
    stages = {k: Counter({field: 0 for field in ('emitted', 'correct_selected_on_positive_queries',
        'abstained_on_positive_queries', 'emitted_unverified_or_wrong_on_positive_queries',
        'emitted_on_negative_queries', 'retained_selected_positive_pairs')})
        for k in ('original', 'clique', 'delayed')}
    evaluated = 0
    for prediction, row in zip(batch.queries, sealed.rows):
        key, status, confidence, state, _ = row
        if key != prediction.window.id or status != prediction.status:
            raise ValueError('exact-ordered-current-decision-source')
        eligible = [w for w in batch.training if
                    w.end_us <= prediction.window.start_us-labels.MIN_TRAIN_SEPARATION_US]
        current = trajectory.envelope(prediction.window)
        pairs = {w.id: pair_category(current, old[w.id]) for w in eligible}
        evaluated += len(pairs); pair_counts.update(pairs.values())
        if evaluated > MAX_QUERIES*MAX_CATALOG:
            raise ValueError('frozen-full-catalog-work-bound')
        if not pairs:
            category = 'no-eligible-training'
        elif 'provided-reference-positive' in pairs.values():
            category = 'provided-reference-positive'
        elif 'unknown-reference-coverage' in pairs.values():
            category = 'unknown-reference-coverage'
        elif all(v == 'provided-reference-negative' for v in pairs.values()):
            category = 'provided-reference-negative'
        else:
            category = 'indeterminate-provided-reference'
        query_counts[category] += 1; query_cells[(category, status, state)] += 1
        selected = 'original-abstention'
        if status == 'candidate':
            if prediction.matched_training_id not in pairs:
                raise ValueError('selected-candidate-not-causally-eligible')
            selected = pairs[prediction.matched_training_id]
            selected_cells[(selected, confidence, state)] += 1
        for name, emitted in [('original', status == 'candidate'),
                              ('clique', status == 'candidate' and confidence == 'retained'),
                              ('delayed', state == 'sequence-confirmed')]:
            stages[name]['emitted'] += emitted
            if category == 'provided-reference-positive':
                stages[name]['correct_selected_on_positive_queries'] += emitted and selected == 'provided-reference-positive'
                stages[name]['abstained_on_positive_queries'] += not emitted
                stages[name]['emitted_unverified_or_wrong_on_positive_queries'] += emitted and selected != 'provided-reference-positive'
            if category == 'provided-reference-negative':
                stages[name]['emitted_on_negative_queries'] += emitted
            if selected == 'provided-reference-positive':
                stages[name]['retained_selected_positive_pairs'] += emitted
    positives = query_counts['provided-reference-positive']; negatives = query_counts['provided-reference-negative']
    selected_positives = sum(n for (c, _, _), n in selected_cells.items() if c == 'provided-reference-positive')
    metrics = {}
    for name, counts in stages.items():
        metrics[name] = {**dict(counts),
            'provided_reference_query_recall': counts['correct_selected_on_positive_queries']/positives if positives else None,
            'provided_reference_negative_query_emission_fraction': counts['emitted_on_negative_queries']/negatives if negatives else None,
            'provided_reference_selected_positive_pair_retention': counts['retained_selected_positive_pairs']/selected_positives if selected_positives else None}
    return {'schema': 'walkthu-sealed-all-catalog-provided-reference-proxy/v1',
        'all_queries': len(batch.queries), 'frozen_training': len(batch.training),
        'evaluated_causally_eligible_pairs': evaluated, 'maximum_pair_evaluations': MAX_QUERIES*MAX_CATALOG,
        'positive_entire_pair_upper_bound_m': POSITIVE_RADIUS_M,
        'negative_box_separation_m': NEGATIVE_SEPARATION_M,
        'reference_full_window_gap_us': labels.MAX_REFERENCE_GAP_US,
        'minimum_training_window_separation_us': labels.MIN_TRAIN_SEPARATION_US,
        'query_proxy_counts': dict(query_counts), 'catalog_pair_proxy_counts': dict(pair_counts),
        'all_query_disposition_by_proxy': [{'proxy': c, 'original_status': s, 'delayed_state': d, 'count': n}
                                         for (c, s, d), n in sorted(query_cells.items())],
        'original_candidate_pair_proxy_by_stage': [{'pair_proxy': c, 'old_confidence': g,
            'delayed_state': d, 'count': n} for (c, g, d), n in sorted(selected_cells.items())],
        'stage_metrics': metrics, 'selected_positive_pair_denominator': selected_positives,
        'positive_query_proxy_denominator': positives,
        'negative_query_proxy_denominator': negatives,
        'all_catalog_not_candidate_only_recall': True,
        'positive_authority': 'provided-NCLT-piecewise-linear-body-trajectory-proxy-only',
        'reference_used_after_decision_seal': True, 'classifier_or_guard_rerun': False,
        'physical_ground_truth': False, 'carry_or_floor_guarantee': False,
        'reference_clock_origin_error_bound_m': None, 'population_false_positive_rate': None,
        'same_set_development_only': True, 'automatic_fix_authorized': False,
        'limits': ['1m entire-box criterion can yield zero positives; no threshold sweep or fitted radius',
                   'Covariance/time/origin uncertainty is not a guaranteed bound',
                   'Overlapping windows and shared enrollment are correlated',
                   'Delayed confirmations are labeled at original window support, not a later physical fix',
                   'Provided trajectory shares inertial/odometry sources; no independent physical truth']}
