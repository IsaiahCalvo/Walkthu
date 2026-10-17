"""MIT. Sealed all-query coverage audit; no matcher, reference or positive labels."""
from collections import Counter
from dataclasses import dataclass
import hashlib
import json

STATUSES = ('candidate', 'no_match', 'ambiguous', 'low_information', 'invalid')
STATES = ('sequence-confirmed', 'contradicted', 'unconfirmed', 'unknown',
          'original-abstention', 'prior-clique-withdrawn')
CATEGORIES = ('provided-reference-negative', 'unknown-reference-coverage',
              'not-established-as-negative', 'no-eligible-training')
_TOKEN = object()


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()


@dataclass(frozen=True)
class Sealed:
    rows: tuple
    digest: str
    token: object


def seal_decisions(decisions, predictions, expected=1374):
    """Labels cannot enter this projection. Include every ordered abstention."""
    if type(expected) is not int or not 0 < expected <= 1374:
        raise ValueError('bounded-fixed-cohort')
    if len(decisions) != expected or len(predictions) != expected:
        raise ValueError('all-query-denominator')
    rows, seen = [], set()
    for index, (d, p) in enumerate(zip(decisions, predictions)):
        key = d.get('query_id')
        if (type(key) is not str or not 0 < len(key) <= 128 or key in seen or
                type(d.get('index')) is not int or d['index'] != index or
                key != p['window']['id'] or p.get('status') not in STATUSES or
                d.get('original_status') != p['status'] or d.get('state') not in STATES or
                d.get('physical_revisit_qualified') is not False or
                d.get('automatic_fix_authorized') is not False):
            raise ValueError('ordered-sealed-query-identity')
        confidence = d.get('original_clique_confidence')
        if p['status'] != 'candidate':
            if confidence != 'original-abstention' or d['state'] != 'original-abstention':
                raise ValueError('abstention-promoted')
        elif confidence not in ('retained', 'withdrawn', 'unknown'):
            raise ValueError('old-clique-confidence')
        elif confidence == 'withdrawn' and d['state'] != 'prior-clique-withdrawn':
            raise ValueError('withdrawal-promoted')
        elif d['state'] == 'sequence-confirmed' and confidence != 'retained':
            raise ValueError('confirmation-without-old-retention')
        if type(d.get('reason')) is not str or not 0 < len(d['reason']) <= 256:
            raise ValueError('bounded-explicit-reason')
        seen.add(key)
        rows.append((key, p['status'], confidence, d['state'], d['reason']))
    frozen = tuple(rows)
    return Sealed(frozen, hashlib.sha256(canonical(frozen)).hexdigest(), _TOKEN)


def require_decision_seal(sealed):
    if type(sealed) is not Sealed or sealed.token is not _TOKEN:
        raise ValueError('seal-decisions-before-category-access')


def audit(sealed, categories):
    require_decision_seal(sealed)
    if len(categories) != len(sealed.rows):
        raise ValueError('complete-category-denominator')
    cells, reasons, totals = Counter(), Counter(), Counter()
    stage = {'original_candidates': 0, 'clique_retained_candidates': 0,
             'delayed_confirmed_candidates': 0}
    for row, category in zip(sealed.rows, categories):
        key, status, confidence, state, reason = row
        if (category.get('query_id') != key or category.get('original_status') != status or
                category.get('guard_confidence') != confidence or
                category.get('offline_reference_category') not in CATEGORIES):
            raise ValueError('exact-category-join-no-positive-inference')
        label = category['offline_reference_category']
        cells[(status, confidence, state, label)] += 1
        reasons[(status, state, reason, label)] += 1
        totals[label] += 1
        stage['original_candidates'] += status == 'candidate'
        stage['clique_retained_candidates'] += status == 'candidate' and confidence == 'retained'
        stage['delayed_confirmed_candidates'] += state == 'sequence-confirmed'
    n = len(sealed.rows)
    return {
        'schema': 'walkthu-revisit-label-coverage-audit/v1', 'queries': n,
        'decision_projection_sha256': sealed.digest,
        'category_counts': {k: totals[k] for k in CATEGORIES},
        'original_status_counts': {k: sum(row[1] == k for row in sealed.rows) for k in STATUSES},
        'delayed_state_counts': {k: sum(row[3] == k for row in sealed.rows) for k in STATES},
        'candidate_stage_counts': stage,
        'candidate_emission_fraction_all_queries': {k: v/n for k, v in stage.items()},
        'all_query_category_state_status_cells': [
            {'original_status': s, 'old_confidence': c, 'delayed_state': d,
             'reference_category': label, 'count': count}
            for (s, c, d, label), count in sorted(cells.items())],
        'reason_by_category_counts': [
            {'original_status': s, 'delayed_state': d, 'reason': reason,
             'reference_category': label, 'count': count}
            for (s, d, reason, label), count in sorted(reasons.items())],
        'reject_all_observed': stage['delayed_confirmed_candidates'] == 0,
        'positive_labels_established_by_this_label_contract': 0,
        'actual_positive_query_count': None, 'positive_recall': None,
        'positive_precision': None, 'population_false_positive_rate': None,
        'useful_detector_qualified': False,
        'qualification_status': 'unknown-positive-authority-and-independent-evaluation',
        'not_negative_is_positive': False, 'new_classifier_or_guard_execution': False,
        'reference_used_for_selection': False, 'reference_body_read_by_coverage_component': False,
        'same_set_development_only': True, 'automatic_fix_authorized': False,
        'physical_revisit_qualified': False,
    }
