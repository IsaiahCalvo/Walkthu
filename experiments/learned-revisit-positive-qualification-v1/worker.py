"""MIT. Child-free postseal saved-metadata audit. No sensor/reference reader."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import resource
import signal
import stat
import time
from coverage import audit, seal_decisions
from positive_proxy import audit_both_catalog
from source_loader import load_source, LABEL_SHA

HERE = Path(__file__).resolve().parent
M = 1024**2


def main():
    started = time.monotonic()
    resource.setrlimit(resource.RLIMIT_AS, (2048*M, 2048*M))
    resource.setrlimit(resource.RLIMIT_FSIZE, (M, M))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    def alarm(*_):
        raise TimeoutError('childfree160s')
    signal.signal(signal.SIGALRM, alarm); signal.setitimer(signal.ITIMER_REAL, 160)
    q = argparse.ArgumentParser(); q.add_argument('--execute', action='store_true')
    q.add_argument('--plan-sha256', required=True); q.add_argument('--output', type=Path, required=True)
    a = q.parse_args(); body = (HERE/'plan.json').read_bytes(); plan = json.loads(body)
    if not a.execute or hashlib.sha256(body).hexdigest() != a.plan_sha256 or plan['released'] is not False:
        raise ValueError('separate-exact-root-lease-required')
    if set(plan['inputs']) != {'new_decisions', 'new_seal', 'new_observation', 'new_tool', 'old_categories', 'old_predictions'}:
        raise ValueError('no-new-reference-or-sensor-input')
    def sources():
        if hashlib.sha256((HERE/'plan.json').read_bytes()).hexdigest() != a.plan_sha256:
            raise ValueError('plan-drift')
        for name, digest in plan['sources'].items():
            if hashlib.sha256((HERE/name).read_bytes()).hexdigest() != digest:
                raise ValueError('source-drift')
        for row in plan['reviewed_existing_sources']:
            p = Path(row['path'])
            if p.stat().st_size != row['bytes'] or hashlib.sha256(p.read_bytes()).hexdigest() != row['sha256']:
                raise ValueError('existing-reviewed-source-drift')
    def read(key):
        pin = plan['inputs'][key]; p = Path(pin['path'])
        if not p.is_absolute() or str(p.resolve()) != str(p) or p.is_symlink() or pin['bytes'] > 2*M:
            raise ValueError('bounded-canonical-input')
        fd = os.open(p, os.O_RDONLY | os.O_NOFOLLOW)
        with os.fdopen(fd, 'rb') as stream:
            st = os.fstat(stream.fileno())
            if not stat.S_ISREG(st.st_mode) or st.st_size != pin['bytes']:
                raise ValueError('regular-pinned-input')
            raw = stream.read(2*M+1)
        if len(raw) != pin['bytes'] or hashlib.sha256(raw).hexdigest() != pin['sha256']:
            raise ValueError('sealed-input-byte-drift')
        return raw
    def write(name, value):
        raw = (json.dumps(value, sort_keys=True, allow_nan=False)+'\n').encode()
        if len(raw) > M:
            raise ValueError('output-file-cap')
        with (a.output/name).open('xb') as stream:
            stream.write(raw); stream.flush(); os.fsync(stream.fileno())
        return hashlib.sha256(raw).hexdigest()
    sources()
    decisions = [json.loads(line) for line in read('new_decisions').splitlines()]
    predictions = json.loads(read('old_predictions'))
    seal = json.loads(read('new_seal')); owner = json.loads(read('new_observation')); tool = json.loads(read('new_tool'))
    if (seal['decisions_sha256'] != plan['inputs']['new_decisions']['sha256'] or seal['queries'] != 1374 or
            seal['reference_labels_read'] is not False or seal['all_queries_preserved'] is not True or
            seal['source_and_input_postguards_verified'] is not True or owner['status'] != 'passed' or
            owner['actual_child_exit'] != 0 or owner['direct_child_reaped'] is not True or
            owner['process_group_absent'] is not True or owner['source_unchanged'] is not True or
            owner['reference_labels_read'] is not False or tool['actual_tool_exit'] != 0 or
            type(tool['actual_tool_session']) is not int or tool['actual_tool_session'] <= 0 or
            tool['direct_child_reaped'] is not True or tool['process_group_absent'] is not True or
            tool['actual_child_pid'] != owner['actual_child_pid'] or
            tool['actual_child_start_ticks'] != owner['actual_child_start_ticks'] or
            tool['files']['owned-observation.json'] != plan['inputs']['new_observation']['sha256'] or
            owner['files']['completion-seal.json']['sha256'] != plan['inputs']['new_seal']['sha256'] or
            owner['files']['decisions.jsonl']['sha256'] != plan['inputs']['new_decisions']['sha256']):
        raise ValueError('actual-all-query-completion-required-before-categories')
    if len(predictions['training']) != 171:
        raise ValueError('original171-training-denominator')
    frozen = seal_decisions(decisions, predictions['queries'])
    if (a.output.exists() or a.output.parent != Path(plan['output_parent']) or
            not a.output.name.startswith('actual-') or any(p.is_symlink() for p in a.output.parents)):
        raise ValueError('fresh-exact-owned-output')
    a.output.mkdir(mode=0o700)
    # Durable all-query decision-only seal BEFORE even opening saved categories.
    pre = write('pre-category-seal.json', {'queries': 1374, 'training': 171,
        'decision_projection_sha256': frozen.digest,
        'decision_file_sha256': plan['inputs']['new_decisions']['sha256'],
        'prediction_file_sha256': plan['inputs']['old_predictions']['sha256'],
        'categories_opened': False, 'new_classifier_or_guard_execution': False})
    categories = [json.loads(line) for line in read('old_categories').splitlines()]
    result = audit(frozen, categories)
    if result['category_counts'] != plan['expected_category_counts']:
        raise ValueError('historical-category-denominator-drift')
    # New reference access is explicit and occurs only after durable full-cohort
    # decision seal. Existing label module enforces exact common NCLT clocks,
    # no extrapolation, entire-window brackets and the same100ms coverage rule.
    labels = load_source(plan['reference_function_source']['path'], LABEL_SHA,
                         '_positive_qualification_exact_nclt_labels')
    training = [labels.Window(**w) for w in predictions['training']]
    queries = [labels.Prediction(labels.Window(**p['window']), p['status'],
               p['matched_training_id'], p['direction'], p['prior_anchor_us'])
               for p in predictions['queries']]
    batch = labels.seal_predictions(training, queries, predictions['cutoff_us'],
                                   predictions['excluded_split_boundary_windows'])
    reference_pin = plan['provided_reference']; reference = Path(reference_pin['path'])
    if (reference.is_symlink() or str(reference.resolve()) != str(reference) or
            reference.stat().st_size != reference_pin['bytes']):
        raise ValueError('exact-canonical-provided-reference')
    def reference_identity():
        s = reference.stat()
        return tuple(getattr(s, k) for k in ('st_dev', 'st_ino', 'st_size', 'st_mtime_ns', 'st_ctime_ns'))
    reference_before = reference_identity()
    write('reference-open-intent.json', {'pre_category_seal_sha256': pre,
        'reference_sha256': reference_pin['sha256'], 'reference_open_attempted_next': True,
        'all_decisions_already_sealed': True})
    trajectory = labels.read_cached_trajectory(batch, reference, reference_pin['sha256'])
    if reference_identity() != reference_before:
        raise ValueError('provided-reference-changed-during-read')
    proxies = audit_both_catalog(batch, trajectory, labels, frozen)
    # Independent unchanged historical labels must still reconcile. Positive
    # proxies do not replace, weaken or relabel the original8m benchmark.
    historical = labels.label_all_queries(batch, trajectory)
    if any(historical['counts'][k] != v for k, v in plan['expected_original_reference_counts'].items()):
        raise ValueError('unchanged-original-reference-summary')
    for key in plan['inputs']: read(key)
    sources()
    if reference_identity() != reference_before:
        raise ValueError('provided-reference-postguard')
    aggregate_sha = write('aggregate.json', result)
    compact_sha = write('compact-colocation-proxy.json', proxies['compact-colocation'])
    ordered_sha = write('ordered-curve-proxy.json', proxies['ordered-curve'])
    work_sha = write('proxy-work.json', proxies['work'])
    write('receipt.json', {'status': 'passed', 'plan_sha256': a.plan_sha256,
        'queries': 1374, 'training': 171, 'pre_category_seal_sha256': pre,
        'aggregate_sha256': aggregate_sha, 'source_and_input_postguards_held': True,
        'compact_colocation_proxy_sha256': compact_sha,
        'ordered_curve_proxy_sha256': ordered_sha, 'proxy_work_sha256': work_sha,
        'new_provided_reference_body_read': True, 'new_sensor_body_read': False,
        'classifier_or_guard_execution': False,
        'wall_lower_bound_before_publication_s': time.monotonic()-started})
    for key in plan['inputs']: read(key)
    sources()
    if reference_identity() != reference_before:
        raise ValueError('provided-reference-final-postguard')
    print(json.dumps({'status': 'passed', 'queries': 1374,
        'compact_colocation_positive_queries': proxies['compact-colocation']['positive_query_proxy_denominator'],
        'ordered_curve_positive_queries': proxies['ordered-curve']['positive_query_proxy_denominator'],
        'physical_positive_recall': None, 'population_false_positive_rate': None,
        'useful_detector_qualified': False}))
    return 0 if time.monotonic()-started < 160 else 1


if __name__ == '__main__':
    raise SystemExit(main())
