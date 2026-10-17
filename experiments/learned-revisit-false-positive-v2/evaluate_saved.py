"""MIT. Child-free saved-metadata evaluator; no reference, matcher or sensor input."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import resource
import signal
import stat
import sys
import time
from guard import analyze

HERE = Path(__file__).resolve().parent
M = 1024**2


def need(value, reason):
    if not value:
        raise ValueError(reason)


def decode(body):
    def pairs(items):
        out = {}
        for key, value in items:
            need(key not in out, 'duplicate-json-key')
            out[key] = value
        return out
    def reject(_):
        raise ValueError('nonfinite-json')
    return json.loads(body, object_pairs_hook=pairs, parse_constant=reject)


def read(pin, cap):
    need(set(pin) == {'path', 'bytes', 'sha256'}, 'exact-file-pin')
    path = Path(pin['path'])
    need(path.is_absolute() and str(path) == str(path.resolve()), 'canonical-no-alias-input')
    need(type(pin['bytes']) is int and 0 < pin['bytes'] <= cap, 'bounded-file-size')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd, 'rb') as f:
        s = os.fstat(f.fileno())
        need(stat.S_ISREG(s.st_mode) and s.st_size == pin['bytes'], 'regular-pinned-file')
        body = f.read(cap+1)
    need(len(body) == pin['bytes'] and hashlib.sha256(body).hexdigest() == pin['sha256'], 'pinned-body-hash')
    return body


def write(path, value):
    body = (json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False)+'\n').encode()
    need(len(body) <= 8*M, 'bounded-output-file')
    with path.open('xb') as f:
        f.write(body); f.flush(); os.fsync(f.fileno())
    return hashlib.sha256(body).hexdigest()


def main():
    started = time.monotonic()
    resource.setrlimit(resource.RLIMIT_AS, (128*M, 128*M))
    resource.setrlimit(resource.RLIMIT_FSIZE, (8*M, 8*M))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    def alarm(*_):
        raise TimeoutError('50-second-child-free-work-bound')
    signal.signal(signal.SIGALRM, alarm); signal.setitimer(signal.ITIMER_REAL, 50)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--execute', action='store_true')
    parser.add_argument('--plan-sha256', required=True)
    args = parser.parse_args()
    need(args.execute, 'explicit-root-execution-release-required')
    body = (HERE/'plan.json').read_bytes()
    need(hashlib.sha256(body).hexdigest() == args.plan_sha256, 'independently-pinned-plan')
    plan = decode(body)
    need(plan['released'] is False and plan['schema'] == 'walkthu-delayed-revisit-metadata-plan/v2',
         'prospective-plan-external-release-required')
    pins = plan['inputs']
    need(set(pins) == {'predictions', 'old_decisions', 'old_worker', 'old_owner', 'old_tool'},
         'no-reference-or-sensor-input')
    need(set(plan['sources']) == {'guard.py', 'test_guard.py', 'evaluate_saved.py', 'README.md'}, 'exact-source-closure')
    def verify():
        for name, sha in plan['sources'].items():
            need(hashlib.sha256((HERE/name).read_bytes()).hexdigest() == sha, 'source-postguard')
        for pin in pins.values():
            read(pin, 2*M)
        need(time.monotonic()-started < 50, 'publication-inclusive-worker-bound')
    verify()
    original = decode(read(pins['predictions'], M))
    need(type(original) is dict and set(original) == {'training', 'queries', 'cutoff_us', 'excluded_split_boundary_windows'},
         'exact-original-prediction-schema')
    rows = [decode(line) for line in read(pins['old_decisions'], 2*M).splitlines()]
    need(len(rows) == len(original['queries']) == 1374 and len(original['training']) == 171,
         'all1374-and-original171-not-selected-subset')
    need(all(row['original_prediction'] == prediction for row, prediction in zip(rows, original['queries'])),
         'unchanged-ordered-original-predictions')
    old_worker, old_owner, old_tool = (decode(read(pins[k], M)) for k in ('old_worker', 'old_owner', 'old_tool'))
    need(old_worker['status'] == 'passed' and old_worker['child_exit'] == 0 and
         old_worker['source_unchanged'] is True and old_worker['all_queries'] == 1374 and
         old_worker['guard_decisions_sha256'] == pins['old_decisions']['sha256'] and
         old_worker['reference_labels_read'] is False and old_worker['original_classifier_rewritten'] is False,
         'actual-prior-metadata-worker')
    need(old_owner['job_passed'] is True and old_owner['inner_receipt_verified'] is True and
         old_owner['job_exit'] == 0 and old_owner['job_cleanup']['remaining'] == [] and
         old_owner['inner_receipt'] == pins['old_worker']['path'] and
         old_owner['inner_receipt_sha256'] == pins['old_worker']['sha256'], 'actual-prior-owner')
    t = old_tool['terminal']; publication = t['publication']
    need(old_tool['actual_tool_exit'] == 0 and t['status'] == 'passed' and
         t['actual_inner_exit'] == 0 and t['publisher_exit'] == 0 and t['final_owned'] == [] and
         t['job_cleanup']['remaining'] == [] and t['publication_cleanup']['remaining'] == [] and
         publication['job_passed'] is True and publication['inner_receipt_verified'] is True and
         publication['receipt'] == pins['old_owner']['path'] and
         publication['sha256'] == pins['old_owner']['sha256'], 'actual-prior-tool-owner-join')
    result = analyze(rows, original['training'])
    need(result['summary']['original_statuses'] == plan['expected_original_statuses'] and
         result['summary']['old_candidate_clique_confidences'] == {'retained': 30, 'withdrawn': 10},
         'unchanged-original-cohort-statuses-and-clique')
    output = Path(plan['output'])
    need(output.is_absolute() and str(output) == str(output.resolve()) and not output.exists(), 'fresh-canonical-output')
    v = os.statvfs(output.parent)
    need(v.f_bavail*v.f_frsize >= 16*M+128*M, 'bounded-workspace-output-plus-reserve')
    output.mkdir(mode=0o700)
    decisions = output/'decisions.jsonl'
    h = hashlib.sha256(); count = 0
    with decisions.open('xb') as f:
        os.chmod(decisions, 0o600)
        for row in result['decisions']:
            line = (json.dumps(row, sort_keys=True, separators=(',', ':'), allow_nan=False)+'\n').encode()
            count += len(line); need(count <= 8*M, 'bounded-all-query-output')
            f.write(line); h.update(line)
        f.flush(); os.fsync(f.fileno())
    summary_sha = write(output/'aggregate.json', result['summary'])
    verify()
    seal = {'schema': 'walkthu-delayed-revisit-metadata-completion/v2', 'queries': 1374,
            'decisions_sha256': h.hexdigest(), 'decision_bytes': count, 'summary_sha256': summary_sha,
            'plan_sha256': args.plan_sha256, 'all_queries_preserved': True,
            'source_and_input_postguards_verified': True, 'reference_labels_read': False,
            'new_DTW_or_sensor_execution': False, 'physical_revisit_qualified': False,
            'automatic_fix_authorized': False, 'external_owned_terminal_and_tool_exit_still_required': True}
    seal_sha = write(output/'completion-seal.json', seal)
    verify()
    write(output/'receipt.json', {'status': 'passed', 'child_exit': 0, 'source_unchanged': True,
          'queries': 1374, 'completion_seal_sha256': seal_sha, 'reference_labels_read': False,
          'wall_lower_bound_before_publication_s': time.monotonic()-started})
    verify()
    sys.stdout.write(json.dumps({'status': 'passed', 'queries': 1374, 'reference_labels_read': False})+'\n')
    sys.stdout.flush()
    return 0 if time.monotonic()-started < 50 else 1


if __name__ == '__main__':
    raise SystemExit(main())
