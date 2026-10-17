"""Offline exact-branch label projection; no matcher, scores or online policy."""
from collections import Counter
import hashlib
import json
import sys
import types

LABEL_SOURCE_SHA256 = 'cbff5580e6257ab4256bbf426702cfbb75d816c38539050dde42dde650a991ad'


def load_labels(body):
    """Attach IDs at existing label branch sites, without changing decisions.

    The original function is also retained and called separately. Actual
    execution must require exact aggregate equality before accepting the join.
    No candidate selection, new geometry, tolerance or threshold is introduced.
    """
    if hashlib.sha256(body).hexdigest() != LABEL_SOURCE_SHA256:
        raise ValueError('unchanged reference definition required')
    source = body.decode('utf-8')
    original = source[source.index('def label_all_queries(batch, trajectory):'):]
    projected = original
    replacements = [
        ('def label_all_queries(batch, trajectory):', 'def projected_labels(batch, trajectory):'),
        ('    statuses = Counter()\n', '    statuses = Counter()\n    projected = []\n'),
        ("if not eligible: counts['no_eligible_training_opportunity'] += 1; continue",
         "if not eligible: counts['no_eligible_training_opportunity'] += 1; projected.append((p.window.id, 'no-eligible-training')); continue"),
        ("if any(d is None for d in distances): counts['unknown_reference_coverage'] += 1; continue",
         "if any(d is None for d in distances): counts['unknown_reference_coverage'] += 1; projected.append((p.window.id, 'unknown-reference-coverage')); continue"),
        ("            counts['nominal_reference_negative_queries'] += 1\n",
         "            counts['nominal_reference_negative_queries'] += 1\n            projected.append((p.window.id, 'provided-reference-negative'))\n"),
        ("else: counts['not_established_as_negative'] += 1",
         "else: counts['not_established_as_negative'] += 1; projected.append((p.window.id, 'not-established-as-negative'))"),
        ("    return {'counts':", "    return projected, {'counts':"),
    ]
    for old, new in replacements:
        if projected.count(old) != 1:
            raise ValueError('exact label branch anchor differs')
        projected = projected.replace(old, new, 1)
    name = '_checked_clique_offline_reference_labels'
    module = types.ModuleType(name); module.__file__ = 'verified-reference_labels.py'
    sys.modules[name] = module  # dataclasses require their actual module.
    exec(compile(source+'\n'+projected, module.__file__, 'exec'), module.__dict__)
    return module, {'source_sha256': LABEL_SOURCE_SHA256,
                    'projected_function_sha256': hashlib.sha256(projected.encode()).hexdigest(),
                    'exact_branch_insertions': len(replacements)}


def sealed_inputs(labels, prediction_body, decision_body, prediction_sha, decision_sha,
                  expected_queries, expected_training):
    if hashlib.sha256(prediction_body).hexdigest() != prediction_sha or hashlib.sha256(decision_body).hexdigest() != decision_sha:
        raise ValueError('previously sealed predictions/guard decisions differ')
    raw = json.loads(prediction_body)
    if type(raw) is not dict or set(raw) != {'training', 'queries', 'cutoff_us', 'excluded_split_boundary_windows'}:
        raise ValueError('exact complete prediction batch required')
    decisions = [json.loads(line) for line in decision_body.splitlines()]
    if len(decisions) != expected_queries or len(raw['queries']) != expected_queries or len(raw['training']) != expected_training:
        raise ValueError('all queries and original training required')
    queries = []
    for p, d in zip(raw['queries'], decisions):
        if (type(d) is not dict or set(d) != {'query_id', 'original_prediction', 'guard'} or
                d['original_prediction'] != p or d['query_id'] != p['window']['id']):
            raise ValueError('complete ordered old/new prediction identity differs')
        guard = d['guard']
        if (guard.get('contract') != 'walkthu-original-temporal-overlap-clique-v1' or
                guard.get('original_status') != p['status'] or
                any(guard.get(k) is not False for k in ('original_classifier_rewritten', 'reference_labels_used',
                    'physical_revisit_qualified', 'automatic_fix_authorized'))):
            raise ValueError('sealed research-only guard authority differs')
        confidence = guard.get('confidence')
        if (p['status'] == 'candidate' and confidence not in ('retained', 'withdrawn', 'unknown') or
                p['status'] != 'candidate' and confidence != 'original-abstention'):
            raise ValueError('guard cannot revive an original abstention')
        queries.append(labels.Prediction(labels.Window(**p['window']), p['status'],
            p['matched_training_id'], p['direction'], p['prior_anchor_us']))
    batch = labels.seal_predictions([labels.Window(**w) for w in raw['training']], queries,
                                   raw['cutoff_us'], raw['excluded_split_boundary_windows'])
    return batch, decisions


def summarize_join(batch, decisions, projected, original_summary, projected_summary):
    if original_summary != projected_summary:
        raise ValueError('mechanical projection changed original aggregate labels')
    if len(projected) != len(batch.queries) or len(decisions) != len(batch.queries):
        raise ValueError('complete all-query label join required')
    totals = Counter(); candidate_cells = Counter(); raw_rows = []
    allowed = {'provided-reference-negative', 'unknown-reference-coverage',
               'not-established-as-negative', 'no-eligible-training'}
    for p, decision, (key, category) in zip(batch.queries, decisions, projected):
        if key != p.window.id or key != decision['query_id'] or category not in allowed:
            raise ValueError('missing/reordered/foreign query label')
        totals[category] += 1
        if p.status == 'candidate':
            candidate_cells[(category, decision['guard']['confidence'])] += 1
        raw_rows.append({'query_id': key, 'original_status': p.status,
            'guard_confidence': decision['guard']['confidence'], 'offline_reference_category': category})
    counts = original_summary['counts']
    expected = {'provided-reference-negative': counts['nominal_reference_negative_queries'],
        'unknown-reference-coverage': counts['unknown_reference_coverage'],
        'not-established-as-negative': counts['not_established_as_negative'],
        'no-eligible-training': counts['no_eligible_training_opportunity']}
    if any(totals[k] != v for k, v in expected.items()) or sum(totals.values()) != counts['all_queries']:
        raise ValueError('original category denominator differs')
    false_by_guard = {g: candidate_cells[('provided-reference-negative', g)] for g in ('retained', 'withdrawn', 'unknown')}
    if sum(false_by_guard.values()) != counts['false_candidate_on_nominal_negative']:
        raise ValueError('all historical false-candidate identities must reconcile')
    return {'all_queries': len(batch.queries), 'reference_category_counts': dict(totals),
        'original_false_candidates': counts['false_candidate_on_nominal_negative'],
        'false_candidates_by_guard': false_by_guard,
        'candidate_reference_categories_by_guard': [
            {'reference_category': category, 'guard_confidence': g, 'count': candidate_cells[(category, g)]}
            for category in sorted(allowed) for g in ('retained', 'withdrawn', 'unknown')],
        'original_label_summary_exact': True, 'classifier_rewritten': False,
        'reference_is_offline_only': True, 'new_dtw_or_training': False,
        'physical_negative_truth_qualified': False, 'population_false_positive_rate': None,
        'automatic_fix_authorized': False, 'independent_heldout_validation': False}, raw_rows
