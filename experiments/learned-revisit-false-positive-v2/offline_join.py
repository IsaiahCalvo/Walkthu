"""MIT. Post-seal category join only; never imports or reruns the decision rule."""
from collections import Counter
import argparse
import hashlib
import json
import os
from pathlib import Path
import resource
import signal
import time


def join(decisions, categories, predictions, expected=1374):
    if not (type(expected) is int and 0 < expected <= 1374 and
            len(decisions) == len(categories) == len(predictions) == expected):
        raise ValueError('full-fixed-cohort-required')
    states = {'sequence-confirmed', 'contradicted', 'unconfirmed', 'unknown',
              'original-abstention', 'prior-clique-withdrawn'}
    labels = {'provided-reference-negative', 'unknown-reference-coverage',
              'not-established-as-negative', 'no-eligible-training'}
    cells, totals, seen, delays = Counter(), Counter(), set(), []
    false_original = false_old_retained = false_confirmed = 0
    missing_delay = 0
    for i, (d, c, p) in enumerate(zip(decisions, categories, predictions)):
        key = d['query_id']
        if (key in seen or type(d['index']) is not int or d['index'] != i or
                key != c['query_id'] or key != p['window']['id'] or
                d['original_status'] != c['original_status'] or d['original_status'] != p['status'] or
                d['original_clique_confidence'] != c['guard_confidence'] or
                d['state'] not in states or c['offline_reference_category'] not in labels or
                d['physical_revisit_qualified'] is not False or d['automatic_fix_authorized'] is not False):
            raise ValueError('exact-sealed-query-state-category-join')
        seen.add(key)
        if ((p['status'] != 'candidate' and
             (d['state'] != 'original-abstention' or c['guard_confidence'] != 'original-abstention')) or
                (p['status'] == 'candidate' and c['guard_confidence'] == 'withdrawn' and
                 d['state'] != 'prior-clique-withdrawn')):
            raise ValueError('sealed-abstention-or-withdrawal-cannot-be-promoted')
        category = c['offline_reference_category']; totals[category] += 1
        cells[(category, d['state'])] += 1
        if p['status'] == 'candidate' and category == 'provided-reference-negative':
            false_original += 1
            false_old_retained += c['guard_confidence'] == 'retained'
            false_confirmed += d['state'] == 'sequence-confirmed'
        if p['status'] == 'candidate' and c['guard_confidence'] == 'retained':
            end, available = p['window'].get('end_us'), d['decision_available_source_us']
            if type(end) is int and type(available) is int and available >= end:
                delays.append((available-end)/1000)
            else:
                missing_delay += 1
    delays.sort()
    return {'queries': expected, 'reference_category_counts': dict(totals),
            'provided_reference_negative_original_candidates': false_original,
            'provided_reference_negative_old_clique_retained': false_old_retained,
            'provided_reference_negative_new_sequence_confirmed': false_confirmed,
            'category_by_new_state': [{'category': c, 'state': s, 'count': n}
                                      for (c, s), n in sorted(cells.items())],
            'old_retained_decision_delay_source_ms': {'observed': len(delays), 'unknown': missing_delay,
                'minimum': delays[0] if delays else None,
                'median_lower': delays[(len(delays)-1)//2] if delays else None,
                'maximum': delays[-1] if delays else None},
            'classifier_or_guard_rerun': False, 'reference_used_for_selection': False,
            'new_reference_trajectory_read': False, 'same_set_development_only': True,
            'independent_sensor_confirmation': False, 'population_false_positive_rate': None,
            'physical_revisit_qualified': False, 'automatic_fix_authorized': False}


def main():
    started = time.monotonic(); mib = 1024**2
    resource.setrlimit(resource.RLIMIT_AS, (128*mib, 128*mib))
    resource.setrlimit(resource.RLIMIT_FSIZE, (mib, mib))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    def timeout(*_):
        raise TimeoutError('postseal-join-20s-worker')
    signal.signal(signal.SIGALRM, timeout); signal.setitimer(signal.ITIMER_REAL, 20)
    q = argparse.ArgumentParser(description=__doc__)
    q.add_argument('--execute', action='store_true'); q.add_argument('--plan-sha256', required=True)
    a = q.parse_args(); here = Path(__file__).resolve().parent
    body = (here/'join-plan.json').read_bytes(); p = json.loads(body)
    if not a.execute or hashlib.sha256(body).hexdigest() != a.plan_sha256:
        raise ValueError('explicit-separate-postseal-lease-and-plan-required')
    if p['schema'] != 'walkthu-delayed-revisit-sealed-category-join-plan/v2' or p['released'] is not False:
        raise ValueError('prospective-plan-external-release-required')
    if set(p['inputs']) != {'new_decisions', 'new_seal', 'new_observation', 'new_tool', 'old_categories', 'old_predictions'}:
        raise ValueError('no-reference-trajectory-or-sensor-argument')
    def read(key):
        pin = p['inputs'][key]; path = Path(pin['path'])
        if not path.is_absolute() or str(path) != str(path.resolve()) or path.is_symlink():
            raise ValueError('canonical-pinned-input')
        raw = path.read_bytes()
        if len(raw) != pin['bytes'] or len(raw) > 2*mib or hashlib.sha256(raw).hexdigest() != pin['sha256']:
            raise ValueError('exact-sealed-body')
        return raw
    def sources():
        for name, digest in p['sources'].items():
            if hashlib.sha256((here/name).read_bytes()).hexdigest() != digest:
                raise ValueError('postseal-join-source-guard')
    sources()
    # Verify all new outcomes and real owned completion BEFORE opening categories.
    decision_body = read('new_decisions'); seal = json.loads(read('new_seal'))
    observed = json.loads(read('new_observation'))
    tool = json.loads(read('new_tool'))
    if (seal['decisions_sha256'] != p['inputs']['new_decisions']['sha256'] or seal['queries'] != 1374 or
            seal['reference_labels_read'] is not False or seal['all_queries_preserved'] is not True or
            seal['source_and_input_postguards_verified'] is not True or
            observed['status'] != 'passed' or observed['actual_child_exit'] != 0 or
            observed['direct_child_reaped'] is not True or observed['process_group_absent'] is not True or
            observed['source_unchanged'] is not True or observed['reference_labels_read'] is not False or
            tool['actual_tool_exit'] != 0 or type(tool['actual_tool_session']) is not int or tool['actual_tool_session'] <= 0 or
            tool['direct_child_reaped'] is not True or tool['process_group_absent'] is not True or
            tool['actual_child_pid'] != observed['actual_child_pid'] or
            tool['actual_child_start_ticks'] != observed['actual_child_start_ticks'] or
            tool['files']['owned-observation.json'] != p['inputs']['new_observation']['sha256'] or
            observed['files']['completion-seal.json']['sha256'] != p['inputs']['new_seal']['sha256'] or
            observed['files']['decisions.jsonl']['sha256'] != p['inputs']['new_decisions']['sha256']):
        raise ValueError('actual-sealed-all1374-prerequisite')
    decisions = [json.loads(line) for line in decision_body.splitlines()]
    categories = [json.loads(line) for line in read('old_categories').splitlines()]
    predictions = json.loads(read('old_predictions'))['queries']
    aggregate = join(decisions, categories, predictions)
    if (aggregate['reference_category_counts'] != {'provided-reference-negative': 1127,
            'unknown-reference-coverage': 22, 'not-established-as-negative': 225} or
            aggregate['provided_reference_negative_original_candidates'] != 37 or
            aggregate['provided_reference_negative_old_clique_retained'] != 28):
        raise ValueError('unchanged-historical-category-and-candidate-denominators')
    for key in p['inputs']: read(key)
    sources()
    out = Path(p['output'])
    if not out.is_absolute() or str(out) != str(out.resolve()) or out.exists():
        raise ValueError('fresh-postseal-output')
    out.mkdir(mode=0o700)
    for name, value in [('aggregate.json', aggregate), ('receipt.json', {
            'status': 'passed', 'child_exit': 0, 'source_unchanged': True, 'queries': 1374,
            'decision_seal_verified_before_category_open': True, 'new_reference_trajectory_read': False,
            'new_classifier_or_guard_execution': False, 'plan_sha256': a.plan_sha256,
            'wall_lower_bound_before_publication_s': time.monotonic()-started})]:
        with (out/name).open('x') as f:
            json.dump(value, f, sort_keys=True, allow_nan=False); f.write('\n'); f.flush()
            os.fsync(f.fileno())
    for key in p['inputs']: read(key)
    sources()
    print(json.dumps({'status': 'passed', 'queries': 1374, 'new_reference_trajectory_read': False}))
    return 0 if time.monotonic()-started < 20 else 1


if __name__ == '__main__':
    raise SystemExit(main())
