"""MIT. Child-free post-seal diagnostic scoring; never an estimator admission."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import resource
import sys
import time

M = 1024**2
HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
REFERENCE_SHA = '24c577e2dcddcd54a4b5d9d988277d00b3b1b64785033bce93775da75eb95fa5'
PREFIXES = (1, 8, 32, 128, 300)


def unique(pairs):
    out = {}
    for k, v in pairs:
        if k in out:
            raise ValueError('duplicate-JSON-key')
        out[k] = v
    return out


def read_json(raw):
    def invalid(_):
        raise ValueError('nonfinite-JSON-number')
    return json.loads(raw, object_pairs_hook=unique, parse_constant=invalid)


def pin(path):
    p = Path(path)
    if p.is_symlink() or not p.is_file():
        raise ValueError('regular-unaliased-pinned-file')
    before = p.stat()
    with p.open('rb') as f:
        digest = hashlib.file_digest(f, 'sha256').hexdigest()
    after = p.stat()
    if (before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns) != (
            after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns):
        raise ValueError('pinned-input-changed-during-hash')
    return {'path': str(p), 'realpath': str(p.resolve(strict=True)),
            'bytes': after.st_size, 'sha256': digest}


def resources():
    stat = dict(v.split() for v in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
    events = dict(v.split() for v in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
    return {'conservative': sum(int(stat[k]) for k in ('anon', 'shmem', 'kernel')),
            'oom': {k: int(events[k]) for k in ('oom', 'oom_kill', 'oom_group_kill')},
            'free': {p: os.statvfs(p).f_bavail*os.statvfs(p).f_frsize
                     for p in ('/workspace', '/tmp')}}


def write(path, value):
    body = (json.dumps(value, sort_keys=True, allow_nan=False, indent=2)+'\n').encode()
    if len(body) > 4*M:
        raise ValueError('private-metric-output-cap')
    with path.open('xb') as f:
        f.write(body)
        f.flush()
        os.fsync(f.fileno())
    return pin(path)


def compute(rows, truth, scope):
    from normalized import normalize, score
    # Fully normalize before any first-anchor association; the row order,
    # denominator and missingness are determined without reference information.
    full_normalized = normalize(rows, scope, 601)
    result = score(rows, truth, scope, 601)
    prefixes = []
    for count in PREFIXES:
        prefix_rows = rows[:count]
        if normalize(prefix_rows, scope, count) != full_normalized[:count]:
            raise ValueError('future-source-normalization-changed-prefix')
        prefix = score(prefix_rows, truth, scope, count)
        if prefix['trace'] != result['trace'][:count]:
            raise ValueError('future-reference-alignment-changed-prefix')
        prefixes.append({'queries': count, 'identical_trace': True,
                         'summary': prefix['summary']})
    return result, prefixes


def main():
    started = time.monotonic()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--plan', required=True)
    parser.add_argument('--sha256', required=True)
    args = parser.parse_args()
    resource.setrlimit(resource.RLIMIT_AS, (256*M, 256*M))
    resource.setrlimit(resource.RLIMIT_FSIZE, (4*M, 4*M))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    resource.setrlimit(resource.RLIMIT_CPU, (30, 30))
    raw = Path(args.plan).read_bytes()
    if len(raw) > 2*M or hashlib.sha256(raw).hexdigest() != args.sha256:
        raise ValueError('externally-pinned-bounded-scoring-plan')
    plan = read_json(raw)
    if set(plan) != {'schema', 'source_pins', 'raw_inputs', 'reference', 'output'} or plan['schema'] != 'walkthu-GNU-v2-post-metrics-plan/v1':
        raise ValueError('fixed-post-metrics-plan-schema')
    required = {str(HERE/n) for n in ('post_metrics.py', 'runner_inputs.py', 'raw_adapter.py', 'normalized.py', 'evaluator.py')}
    required |= {str(ROOT/'experiments'/n) for n in (
        'public-device-translation-score/assess.py', 'basalt-optimizer-admission/classify.py')}
    if set(plan['source_pins']) != required:
        raise ValueError('complete-post-metrics-source-boundary')
    def sources():
        for path, expected in plan['source_pins'].items():
            if pin(path) != expected:
                raise ValueError('post-metrics-source-drift')
    sources()
    output = Path(plan['output'])
    parent = Path('/workspace/scratch/native-basalt-gnu-accuracy-external')
    if output.parent != parent or output.exists() or any(p.is_symlink() for p in output.parents):
        raise ValueError('fresh-private-output-boundary')
    before = resources()
    if before['conservative']+256*M >= 15*1024**3 or before['free']['/tmp'] < 512*M or before['free']['/workspace'] < 144*M:
        raise ValueError('fresh-memory-and-filesystem-admission')
    parent.mkdir(exist_ok=True)
    output.mkdir(mode=0o700)
    def final_guard():
        sources()
        current = resources()
        if (current['conservative'] >= 15*1024**3 or current['oom'] != before['oom'] or
                current['free']['/tmp'] < 512*M or current['free']['/workspace'] < 128*M):
            raise ValueError('final-resource-guard')
        if time.monotonic()-started >= 55:
            raise ValueError('observed-whole-scoring-time-cap')
        return current
    receipt = {'schema': 'walkthu-GNU-v2-post-metrics-receipt/v1', 'status': 'pending',
               'plan_sha256': args.sha256, 'reference_read': False, 'GT_input_to_estimator': False,
               'child_processes_launched': 0, 'physical_accuracy_qualified': False,
               'walking_heading': None, 'app_gate_changed': False, 'before': before,
               'requires_actual_tool_exit0': True, 'requires_actual_tool_wall_less_than60s': True}
    try:
        from runner_inputs import prepare
        prepared = prepare(plan['raw_inputs'])
        if set(prepared) != {'rows', 'scope', 'proof'}:
            raise ValueError('exact-sealed-raw-preparation-contract')
        from normalized import normalize
        normalize(prepared['rows'], prepared['scope'], 601)
        receipt.update(raw_proof_prepared=True, proof=prepared['proof'])
        # This is the first point at which reference bytes may be hashed/read.
        ref = plan['reference']
        if ref['sha256'] != REFERENCE_SHA or ref['bytes'] != 1876721 or pin(ref['path']) != ref:
            raise ValueError('fixed-public-author-clock-IMU-reference')
        from evaluator import rigid
        truth = rigid.load_truth(ref['path'])
        receipt['reference_read'] = True
        result, prefixes = compute(prepared['rows'], truth, prepared['scope'])
        private = write(output/'private-error-trace.json', result['trace'])
        aggregate = write(output/'aggregate.json', {'summary': result['summary'], 'prefixes': prefixes})
        sources()
        if pin(ref['path']) != ref:
            raise ValueError('reference-postguard')
        # Revalidate all original file/hash/owner/retirement seals after scoring.
        repeated = prepare(plan['raw_inputs'])
        if repeated != prepared:
            raise ValueError('raw-proof-postguard')
        after = final_guard()
        if time.monotonic()-started >= 50:
            raise ValueError('observed-scoring-phase-time-cap')
        receipt.update(status='passed', queries=601, prefix_queries=sum(PREFIXES),
                       prefix_count=len(PREFIXES), source_pre_post_held=True,
                       scope=prepared['scope'], private_trace=private, aggregate=aggregate, after=after)
    except BaseException as error:
        # No error message may echo source rows, positions or reference values.
        receipt.update(status='failed', error_type=type(error).__name__)
    receipt['elapsed_s'] = time.monotonic()-started
    saved = write(output/'receipt.json', receipt)
    try:
        final_guard()
        body = (json.dumps({'status': receipt['status'], 'receipt': saved,
                            'wall_s': time.monotonic()-started})+'\n').encode()
        os.set_blocking(sys.stdout.fileno(), False)
        if len(body) > 8192 or os.write(sys.stdout.fileno(), body) != len(body):
            return 1
        final_guard()
    except (OSError, ValueError):
        return 1
    return 0 if receipt['status'] == 'passed' else 1


if __name__ == '__main__':
    raise SystemExit(main())
