"""MIT. Delayed disjoint-window falsifier; no reference, magnetic values or fix API."""
from collections import Counter
from dataclasses import dataclass

CONTRACT = 'walkthu-delayed-disjoint-revisit-falsifier/v2'
OLD = 'walkthu-original-temporal-overlap-clique-v1'
STATUSES = {'candidate', 'no_match', 'ambiguous', 'low_information', 'invalid'}


@dataclass(frozen=True)
class Window:
    id: str
    start: int
    end: int
    scope: str


def _label(v, cap=256):
    if type(v) is not str or not 0 < len(v) <= cap:
        raise ValueError('bounded-source-identity')
    return v


def window(v):
    if type(v) is not dict or set(v) != {'id', 'start_us', 'end_us', 'scope'}:
        return None
    _label(v['id'], 128); _label(v['scope'])
    if type(v['start_us']) is not int or type(v['end_us']) is not int or not 0 <= v['start_us'] < v['end_us'] <= 9223372036854775807:
        return None
    return Window(v['id'], v['start_us'], v['end_us'], v['scope'])


def analyze(rows, training, expected_queries=1374, expected_training=171):
    """A diagnostic delayed rule, not an independent-evidence or place certificate.

    The first source-disjoint later QUERY is chosen from ALL statuses. Never skip
    an abstention to find a favorable candidate. Missing intervening time blocks
    selection. Retained current/follow-up clique status comes from the old sealed
    guard; this function cannot authenticate that receipt by a caller Boolean.
    """
    if (type(expected_queries) is not int or not 1 <= expected_queries <= 1374 or
            type(expected_training) is not int or not 1 <= expected_training <= 1024 or
            type(rows) is not list or len(rows) != expected_queries or
            type(training) is not list or len(training) != expected_training):
        raise ValueError('complete-frozen-denominator')
    by_id = {}
    for raw in training:
        if type(raw) is not dict:
            raise ValueError('training-metadata-object')
        key = _label(raw.get('id'), 128)
        if key in by_id:
            raise ValueError('duplicate-enrolled-source-ID')
        by_id[key] = window(raw)
    parsed, seen, original, old_confidence = [], set(), Counter(), Counter()
    prior = None
    for row in rows:
        if type(row) is not dict or set(row) != {'query_id', 'original_prediction', 'guard'}:
            raise ValueError('sealed-old-guard-row-schema')
        p, g = row['original_prediction'], row['guard']
        if type(p) is not dict or type(g) is not dict or type(p.get('window')) is not dict:
            raise ValueError('old-prediction-and-guard-required')
        key = _label(row['query_id'], 128)
        if key in seen or p['window'].get('id') != key or p.get('status') not in STATUSES:
            raise ValueError('original-query-identity-status')
        if (g.get('contract') != OLD or g.get('original_status') != p['status'] or
                g.get('original_classifier_rewritten') is not False or g.get('reference_labels_used') is not False or
                g.get('physical_revisit_qualified') is not False or g.get('automatic_fix_authorized') is not False):
            raise ValueError('unchanged-reference-free-old-guard-required')
        allowed = {'retained', 'withdrawn', 'unknown'} if p['status'] == 'candidate' else {'original-abstention'}
        if g.get('confidence') not in allowed:
            raise ValueError('old-confidence-status')
        q = window(p['window'])
        if q is not None and prior is not None and (q.start <= prior.start or q.end <= prior.end):
            raise ValueError('nonchronological-source-query-windows')
        if q is not None:
            prior = q
        seen.add(key); parsed.append((key, p, g, q)); original[p['status']] += 1
        if p['status'] == 'candidate': old_confidence[g['confidence']] += 1
    decisions = []
    for index, (key, p, g, q) in enumerate(parsed):
        state, reason, follow, published = 'unknown', 'source-time-unavailable', None, None
        if p['status'] != 'candidate':
            state, reason = 'original-abstention', 'original-abstention-preserved'
            published = None if q is None else q.end
        elif g['confidence'] != 'retained':
            state, reason = 'prior-clique-withdrawn' if g['confidence'] == 'withdrawn' else 'unknown', 'prior-clique-not-retained'
            published = None if q is None else q.end
        elif q is not None:
            next_row = None
            for other in parsed[index+1:]:
                if other[3] is None:
                    reason = 'intervening-query-time-unavailable'
                    break
                if other[3].start > q.end:  # Original CLOSED intervals must not overlap.
                    next_row = other
                    break
            else:
                reason = 'no-disjoint-followup-before-cohort-end'
                published = None if parsed[-1][3] is None else parsed[-1][3].end
            if next_row is not None:
                follow, p2, g2, q2 = next_row
                published = q2.end  # Never at the original candidate's timestamp.
                if q.scope != q2.scope:
                    reason = 'followup-source-scope-mismatch'
                elif p2['status'] != 'candidate':
                    state, reason = 'unconfirmed', 'first-disjoint-query-original-abstention'
                elif g2['confidence'] != 'retained':
                    state, reason = 'unconfirmed', 'first-disjoint-query-clique-not-retained'
                elif p.get('direction') not in ('forward', 'reverse') or p2.get('direction') not in ('forward', 'reverse'):
                    reason = 'original-direction-unavailable'
                elif p['direction'] != p2['direction']:
                    state, reason = 'contradicted', 'direction-changed-under-same-pass-assumption'
                else:
                    a, b = by_id.get(p.get('matched_training_id')), by_id.get(p2.get('matched_training_id'))
                    if a is None or b is None:
                        reason = 'selected-enrollment-metadata-unavailable'
                    elif a.scope != q.scope or b.scope != q.scope:
                        reason = 'selected-enrollment-scope-mismatch'
                    elif max(a.start, b.start) <= min(a.end, b.end):
                        state, reason = 'unconfirmed', 'same-or-overlapping-enrolled-support'
                    elif ((p['direction'] == 'forward' and a.end < b.start) or
                          (p['direction'] == 'reverse' and b.end < a.start)):
                        state, reason = 'sequence-confirmed', 'two-disjoint-ordered-magnetic-hypotheses-only'
                    else:
                        state, reason = 'contradicted', 'enrollment-order-reversed-under-same-pass-assumption'
        decisions.append({'index': index, 'query_id': key, 'original_status': p['status'],
            'original_clique_confidence': g['confidence'], 'state': state, 'reason': reason,
            'followup_query_id': follow, 'decision_available_source_us': published,
            'confirmation_delay_us': published-q.end if state == 'sequence-confirmed' else None,
            'physical_revisit_qualified': False, 'automatic_fix_authorized': False})
    return {'decisions': decisions, 'summary': {'contract': CONTRACT, 'queries': len(rows),
        'training': len(training), 'original_statuses': dict(original), 'old_candidate_clique_confidences': dict(old_confidence),
        'new_states': dict(Counter(d['state'] for d in decisions)),
        'reasons': dict(Counter(d['reason'] for d in decisions)), 'extra_DTW_calls': 0,
        'new_training_or_reference_selection': False, 'reference_labels_read': False,
        'independent_sensor_confirmation': False, 'population_false_positive_rate': None,
        'same_set_development_only': True, 'physical_revisit_qualified': False, 'automatic_fix_authorized': False}}


def as_of(decision, source_us):
    """Only show a delayed result after its actual follow-up window is complete."""
    if type(source_us) is not int or source_us < 0:
        raise ValueError('actual-source-availability-time')
    result = dict(decision)
    if decision['decision_available_source_us'] is None or source_us < decision['decision_available_source_us']:
        result.update(state='awaiting-source-evidence', reason='later-window-not-yet-available',
                      followup_query_id=None, decision_available_source_us=None, confirmation_delay_us=None)
    return result
