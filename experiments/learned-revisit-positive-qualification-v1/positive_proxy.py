"""MIT. Fixed postseal NCLT provided-reference proxy; never online evidence."""
from collections import Counter
import math
from coverage import require_decision_seal
from ordered_curve import Curves, Work, ordered_pair, RADIUS_M, MAX_CACHED_KNOTS, MAX_PHASE_ENDPOINTS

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


def box_metrics(a, b):
    """Enclose every pair of points of both entire bracketed3D window curves.

    Boxes include outside boundary brackets, so this is conservative: an
    overlapping box does not prove either a revisit or a negative.
    """
    a, b = bounds(a), bounds(b)
    if a is None or b is None:
        return None
    lower_a, upper_a = a; lower_b, upper_b = b
    upper = math.hypot(*(max(abs(lo_a-hi_b), abs(hi_a-lo_b))
                         for lo_a, hi_a, lo_b, hi_b in zip(lower_a, upper_a, lower_b, upper_b)))
    separation = math.hypot(*(max(0, lo_a-hi_b, lo_b-hi_a)
                              for lo_a, hi_a, lo_b, hi_b in zip(lower_a, upper_a, lower_b, upper_b)))
    if not math.isfinite(upper) or not math.isfinite(separation):
        return None
    return upper, separation


def compact_category(metrics):
    if metrics is None:
        return 'unknown-reference-coverage'
    upper, separation = metrics
    if upper <= POSITIVE_RADIUS_M:
        return 'provided-reference-positive'
    if separation >= NEGATIVE_SEPARATION_M:
        return 'provided-reference-negative'
    return 'indeterminate-provided-reference'


def pair_category(a, b):
    return compact_category(box_metrics(a, b))


class Accumulator:
    def __init__(self, kind):
        self.kind = kind
        self.query_counts = Counter({k: 0 for k in ('provided-reference-positive', 'provided-reference-negative',
            'indeterminate-provided-reference', 'unknown-reference-coverage', 'no-eligible-training')})
        self.pair_counts = Counter({k: 0 for k in ('provided-reference-positive', 'provided-reference-negative',
            'indeterminate-provided-reference', 'unknown-reference-coverage')})
        self.selected_cells, self.query_cells = Counter(), Counter()
        self.direction_mismatches = 0
        self.stages = {k: Counter({field: 0 for field in ('emitted', 'correct_selected_on_positive_queries',
            'abstained_on_positive_queries', 'emitted_unverified_or_wrong_on_positive_queries',
            'emitted_on_negative_queries', 'retained_selected_positive_pairs')})
            for k in ('original', 'clique', 'delayed')}

    def observe(self, prediction, row, pairs, directions):
        key, status, confidence, state, _ = row
        self.pair_counts.update(pairs.values())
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
        self.query_counts[category] += 1; self.query_cells[(category, status, state)] += 1
        selected = 'original-abstention'
        direction_ok = False
        if status == 'candidate':
            if prediction.matched_training_id not in pairs:
                raise ValueError('selected-candidate-not-causally-eligible')
            selected = pairs[prediction.matched_training_id]
            direction_ok = (self.kind == 'compact-colocation' or
                            prediction.direction in directions[prediction.matched_training_id])
            self.direction_mismatches += selected == 'provided-reference-positive' and not direction_ok
            self.selected_cells[(selected, confidence, state)] += 1
        correct = selected == 'provided-reference-positive' and direction_ok
        for name, emitted in [('original', status == 'candidate'),
                              ('clique', status == 'candidate' and confidence == 'retained'),
                              ('delayed', state == 'sequence-confirmed')]:
            self.stages[name]['emitted'] += emitted
            if category == 'provided-reference-positive':
                self.stages[name]['correct_selected_on_positive_queries'] += emitted and correct
                self.stages[name]['abstained_on_positive_queries'] += not emitted
                self.stages[name]['emitted_unverified_or_wrong_on_positive_queries'] += emitted and not correct
            if category == 'provided-reference-negative':
                self.stages[name]['emitted_on_negative_queries'] += emitted
            if correct:
                self.stages[name]['retained_selected_positive_pairs'] += emitted

    def report(self, batch, labels, evaluated):
        positives = self.query_counts['provided-reference-positive']; negatives = self.query_counts['provided-reference-negative']
        selected_positives = sum(n for (c, _, _), n in self.selected_cells.items() if c == 'provided-reference-positive')
        metrics = {}
        prefix = 'compact_colocation' if self.kind == 'compact-colocation' else 'ordered_curve_direction_checked'
        for name, counts in self.stages.items():
            metrics[name] = {**dict(counts),
                prefix+'_query_recall': counts['correct_selected_on_positive_queries']/positives if positives else None,
                'provided_reference_negative_query_emission_fraction': counts['emitted_on_negative_queries']/negatives if negatives else None,
                prefix+'_selected_positive_pair_retention': counts['retained_selected_positive_pairs']/selected_positives if selected_positives else None}
        return {'schema': 'walkthu-sealed-all-catalog-provided-reference-proxy/v2', 'proxy_kind': self.kind,
        'all_queries': len(batch.queries), 'frozen_training': len(batch.training),
        'evaluated_causally_eligible_pairs': evaluated, 'maximum_pair_evaluations': MAX_QUERIES*MAX_CATALOG,
        'positive_distance_bound_m': POSITIVE_RADIUS_M,
        'positive_criterion': 'entire-cross-product-of3D-boxes' if self.kind == 'compact-colocation' else 'max-paired3D-distance-at-all-union-knots-fixed-normalized-forward-or-reverse-phase',
        'negative_box_separation_m': NEGATIVE_SEPARATION_M,
        'reference_full_window_gap_us': labels.MAX_REFERENCE_GAP_US,
        'minimum_training_window_separation_us': labels.MIN_TRAIN_SEPARATION_US,
        'query_proxy_counts': dict(self.query_counts), 'catalog_pair_proxy_counts': dict(self.pair_counts),
        'all_query_disposition_by_proxy': [{'proxy': c, 'original_status': s, 'delayed_state': d, 'count': n}
                                         for (c, s, d), n in sorted(self.query_cells.items())],
        'original_candidate_pair_proxy_by_stage': [{'pair_proxy': c, 'old_confidence': g,
            'delayed_state': d, 'count': n} for (c, g, d), n in sorted(self.selected_cells.items())],
        'stage_metrics': metrics, 'selected_positive_pair_denominator': selected_positives,
        'positive_query_proxy_denominator': positives,
        'negative_query_proxy_denominator': negatives,
        'selected_positive_pair_direction_mismatches': self.direction_mismatches,
        'all_catalog_not_candidate_only_recall': True,
        'positive_authority': 'provided-NCLT-piecewise-linear-body-trajectory-proxy-only',
        'reference_used_after_decision_seal': True, 'classifier_or_guard_rerun': False,
        'physical_ground_truth': False, 'carry_or_floor_guarantee': False,
        'reference_clock_origin_error_bound_m': None, 'population_false_positive_rate': None,
        'same_set_development_only': True, 'automatic_fix_authorized': False,
        'limits': ['Compact co-location excludes perfect moving revisits with diameter>1m; it is NOT general revisit recall',
                   'Ordered curve uses fixed normalized phase and may miss real speed-varying revisits; no DTW or time fit',
                   'Either strict criterion can yield zero positives; no threshold sweep or fitted radius',
                   'Covariance/time/origin uncertainty is not a guaranteed bound',
                   'Overlapping windows and shared enrollment are correlated',
                   'Delayed confirmations are labeled at original window support, not a later physical fix',
                   'Provided trajectory shares inertial/odometry sources; no independent physical truth']}


def audit_both_catalog(batch, trajectory, labels, sealed):
    """One full-catalog traversal; distinct compact and moving-path labels."""
    require_decision_seal(sealed); labels.require_seal(batch)
    if (type(trajectory) is not labels.Trajectory or trajectory._batch is not batch or
            len(batch.training) > MAX_CATALOG or len(batch.queries) > MAX_QUERIES or
            len(batch.queries) != len(sealed.rows) or RADIUS_M != POSITIVE_RADIUS_M or
            labels.MIN_TRAIN_SEPARATION_US != 30_000_000 or
            labels.MAX_REFERENCE_GAP_US != 100_000 or labels.NEGATIVE_DISTANCE_M != 8.0):
        raise ValueError('same-sealed-batch-fixed-source-coverage-policy')
    old = {w.id: trajectory.envelope(w) for w in batch.training}
    accumulators = [Accumulator('compact-colocation'), Accumulator('ordered-curve')]
    work = Work(); curves = Curves(trajectory, labels, batch, work)
    evaluated = 0; pruned = compact_proofs = phase_pairs = 0
    for prediction, row in zip(batch.queries, sealed.rows):
        if row[0] != prediction.window.id or row[1] != prediction.status:
            raise ValueError('exact-ordered-current-decision-source')
        current = trajectory.envelope(prediction.window)
        compact, ordered, directions = {}, {}, {}
        for old_window in batch.training:
            if old_window.end_us > prediction.window.start_us-labels.MIN_TRAIN_SEPARATION_US:
                continue
            evaluated += 1
            if evaluated > MAX_QUERIES*MAX_CATALOG:
                raise ValueError('frozen-full-catalog-work-bound')
            metrics = box_metrics(current, old[old_window.id])
            label = compact_category(metrics); compact[old_window.id] = label
            minimum = None if metrics is None else metrics[1]
            if minimum is not None and minimum > RADIUS_M: pruned += 1
            elif label == 'provided-reference-positive': compact_proofs += 1
            elif label != 'unknown-reference-coverage': phase_pairs += 1
            ordered[old_window.id], directions[old_window.id] = ordered_pair(
                prediction.window, old_window, label, minimum, curves)
        accumulators[0].observe(prediction, row, compact, {})
        accumulators[1].observe(prediction, row, ordered, directions)
    result = {a.kind: a.report(batch, labels, evaluated) for a in accumulators}
    result['work'] = {'catalog_pairs_once': evaluated, 'maximum_catalog_pairs': MAX_QUERIES*MAX_CATALOG,
        'box_minimum_over1m_pruned': pruned, 'compact_bound_proves_both_directions': compact_proofs,
        'phase_comparison_pairs': phase_pairs, 'reserved_curve_knots': work.reserved_knots,
        'maximum_reserved_curve_knots': MAX_CACHED_KNOTS, 'phase_union_endpoint_evaluations': work.phase_endpoints,
        'maximum_phase_union_endpoint_evaluations': MAX_PHASE_ENDPOINTS,
        'work_bound_exceeded_means_whole_audit_failed_not_partial_labels': True}
    return result


def audit_catalog(batch, trajectory, labels, sealed):
    """Compatibility entry for authored compact-only assertions; not general recall."""
    return audit_both_catalog(batch, trajectory, labels, sealed)['compact-colocation']
