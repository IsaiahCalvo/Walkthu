"""Prospective SINGLE matcher pass. Execution requires a separately released slot.

The old two-pass authored parity helper is deliberately not called here.
"""
import argparse
import base64
from collections import Counter
import csv
import ctypes
from dataclasses import asdict
import hashlib
import io
import json
import os
from pathlib import Path
import resource
import signal
import subprocess
import sys
import time
import types
import uuid

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
MIB = 1024**2


def sha(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(MIB), b''):
            digest.update(block)
    return digest.hexdigest()


def write(path, value):
    pending = path.with_suffix('.pending')
    with pending.open('w') as stream:
        json.dump(value, stream, sort_keys=True, indent=2, allow_nan=False)
        stream.write('\n'); stream.flush(); os.fsync(stream.fileno())
    pending.replace(path)


def verify(expected):
    body = (HERE/'actual-plan.json').read_bytes()
    if hashlib.sha256(body).hexdigest() != expected:
        raise RuntimeError('externally expected actual plan differs')
    plan = json.loads(body)
    if sha(Path(plan['python']).resolve()) != plan['python_resolved_sha256']:
        raise RuntimeError('planned interpreter identity differs')
    record = Path(plan['numpy_record']['path'])
    record_bytes = record.read_bytes()
    if hashlib.sha256(record_bytes).hexdigest() != plan['numpy_record']['sha256']:
        raise RuntimeError('cached NumPy wheel metadata differs')
    # RECORD supplies previously installed wheel digests, not newly invented
    # package hashes. Actual bytes are checked only during the released run.
    for relative, encoded, size in csv.reader(io.StringIO(record_bytes.decode())):
        if not encoded:
            continue
        algorithm, expected_digest = encoded.split('=', 1)
        path = (record.parent.parent/relative).resolve()
        if algorithm != 'sha256' or not path.is_relative_to(Path(plan['numpy_record']['venv']).resolve()):
            raise RuntimeError('unsupported/out-of-venv NumPy dependency')
        actual = base64.urlsafe_b64encode(bytes.fromhex(sha(path))).decode().rstrip('=')
        if actual != expected_digest or path.stat().st_size != int(size):
            raise RuntimeError('cached NumPy dependency bytes differ')
    checked = {}
    for relative, pin in plan['source_sha256'].items():
        source = (REPO/relative).read_bytes()
        if hashlib.sha256(source).hexdigest() != pin:
            raise RuntimeError('actual execution source changed')
        checked[relative] = source
    return plan, checked


def load(name, relative, checked):
    module = types.ModuleType(name); module.__file__ = str(REPO/relative)
    sys.modules[name] = module
    exec(compile(checked[relative], module.__file__, 'exec'), module.__dict__)
    return module


def observed_reference_read(reader, batch, path, expected, state, persist):
    """Called only by the verified factory; track actual open, not an intention."""
    original_open = Path.open
    state['reference_factory_entered'] = True
    persist()
    def observed_open(current, *args, **kwargs):
        if current != path:
            return original_open(current, *args, **kwargs)
        state['reference_access_attempted'] = True
        persist()
        try:
            stream = original_open(current, *args, **kwargs)
        except BaseException:
            state['reference_open_failed'] = True
            persist()
            raise
        state.update(reference_opened=True, reference_access_started=True)
        try:
            persist()
        except BaseException:
            stream.close()
            raise
        return stream
    Path.open = observed_open
    try:
        return reader(batch, path, expected)
    finally:
        Path.open = original_open


def worker(attempt, started, expected):
    plan, checked = verify(expected)
    observer = load('_actual_match_support', plan['observer_source'], checked)
    state = {'status': 'pending', 'phase': 'historical-metadata', 'reference_access_started': False}
    destination = attempt/'worker.json'; write(destination, state)
    def check():
        if time.monotonic()-started >= 280:
            raise TimeoutError('inclusive actual work cap exceeded')
    support = None
    try:
        # Historical prediction metadata contains no raw magnetic/reference body.
        historic = Path(plan['historical_predictions']['path'])
        raw = historic.read_bytes()
        if len(raw) != plan['historical_predictions']['bytes'] or hashlib.sha256(raw).hexdigest() != plan['historical_predictions']['sha256']:
            raise RuntimeError('historical predictions changed')
        old_predictions = json.loads(raw)
        old_diagnostic = json.loads(checked[plan['old_diagnostic_source']])['modes']['frozen_first_half']['diagnostic']
        old_labels = json.loads(checked[plan['old_aggregate_source']])['labels']
        state['phase'] = 'single-instrumented-prediction-pass'; write(destination, state)
        signal_file = Path(plan['signal']['path'])
        if signal_file.stat().st_size != plan['signal']['bytes'] or sha(signal_file) != plan['signal']['sha256']:
            raise RuntimeError('signal identity changed')
        support = observer.SupportObserver(attempt/'support.jsonl')
        with observer.load_modules(REPO, support) as (engine, labels, orchestration):
            rows, parse_counts = engine.read_magnetic(signal_file)
            if len(rows) != 269979:
                raise RuntimeError('fixed source denominator differs')
            batch, diagnostic, phases = orchestration.generate_predictions(engine, labels, rows, check)
            metadata = {'cutoff_us': batch.cutoff_us, 'training': [asdict(w) for w in batch.training],
                'queries': [asdict(p) for p in batch.queries],
                'excluded_split_boundary_windows': batch.excluded_split_boundary_windows,
                'all_queries_retained': len(batch.queries) == phases.get('verification', 0)}
            if (observer.canonical(metadata) != observer.canonical(old_predictions) or diagnostic != old_diagnostic or
                    len(batch.training) != 171 or len(batch.queries) != 1374 or
                    dict(Counter(p.status for p in batch.queries)) != plan['expected_statuses']):
                raise RuntimeError('historical status/anchor/direction/index/counters differ; no reference access')
            seal = support.seal(batch, labels, attempt/'predictions.json')
            write(attempt/'prediction-seal.json', {'predictions_sha256': seal.hashes[1], 'support_sha256': seal.hashes[0],
                'all_predictions_sealed_before_reference_access': True, 'original_matcher_passes_this_attempt': 0,
                'instrumented_matcher_passes': 1, 'extra_dtw_calls_by_observer': 0,
                'historical_metadata_and_counters_equal': True, 'historical_score_binary64_equality_available': False})
            del rows
            check()
            state.update(phase='post-seal-reference-support', reference_access_attempted=False, reference_opened=False); write(destination, state)
            reference = plan['reference']
            def verified_reference_factory():
                return observed_reference_read(labels.read_cached_trajectory, batch,
                    Path(reference['path']), reference['sha256'], state, lambda: write(destination, state))
            summary = observer.summarize_reference_support(seal, batch, labels, verified_reference_factory)
            if summary['unchanged_all_query_labels'] != old_labels:
                raise RuntimeError('existing full-query reference labels differ')
            check(); verify(expected)
            seal.before_reference_access(lambda: None)
            if sha(signal_file) != plan['signal']['sha256']:
                raise RuntimeError('signal changed during actual run')
            summary.update(source_rows=269979, frozen_training_windows=171, heldout_queries=1374,
                historical_status_anchor_direction_exact=True, historical_counters_exact=True,
                historical_binary64_score_equality_available=False, source_rows_parsed_once=True,
                extra_dtw_calls_by_observer=0, parse_counts=parse_counts)
            write(attempt/'aggregate.json', summary)
            state.update(status='passed', phase='terminal', source_unchanged=True,
                predictions_sealed_before_reference_access=True, actual_work_wall_lower_bound_s=time.monotonic()-started)
    except BaseException as error:
        state.update(status='failed', error_type=type(error).__name__, error=str(error))
    finally:
        if support is not None:
            support.close_failed()
        write(destination, state)
    return 0 if state['status'] == 'passed' and time.monotonic()-started < 280 else 1


def resources(plan):
    stat = dict(line.split() for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
    events = dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
    used = sum(int(stat[k]) for k in ('anon', 'shmem', 'kernel'))
    def free(path):
        s = os.statvfs(path); return s.f_bavail*s.f_frsize
    return {'anon_shmem_kernel': used, 'forecast': used+plan['forecast_growth_bytes'],
            'oom': int(events['oom']), 'oom_kill': int(events['oom_kill']),
            'tmp_free': free('/tmp'), 'overlay_free': free(REPO),
            'output_free': free(plan['external_output_root']),
            'output_device': Path(plan['external_output_root']).stat().st_dev,
            'source_device': REPO.stat().st_dev}


def guard_reason(current, initial=None):
    if current['forecast'] >= 15*1024**3:
        return 'projected-memory-cap'
    if current['tmp_free'] < 512*MIB:
        return 'tmp-reserve'
    if current['overlay_free'] < 128*MIB:
        return 'source-filesystem-reserve'
    # Admission pays for the entire prospective output before spawn; runtime
    # retains the128MiB untouched reserve plus32MiB publication margin.
    output_floor = (192+128+32)*MIB if initial is None else (128+32)*MIB
    if current['output_free'] < output_floor:
        return 'exact-output-filesystem-reserve'
    if initial is not None and any(current[k] != initial[k] for k in ('oom', 'oom_kill')):
        return 'oom-counter-delta'
    return None


def limits():
    os.sched_setaffinity(0, {1})
    resource.setrlimit(resource.RLIMIT_AS, (2*1024**3, 2*1024**3))
    resource.setrlimit(resource.RLIMIT_FSIZE, (128*MIB, 128*MIB))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))


def check_outputs(attempt):
    files = list(attempt.iterdir())
    if (len(files) > 32 or any(p.is_symlink() or not p.is_file() or p.stat().st_size >= 128*MIB for p in files) or
            sum(p.stat().st_size for p in files) >= 192*MIB):
        raise RuntimeError('bounded output namespace exceeded')


def main():
    started = time.monotonic()
    inherited_hard = resource.getrlimit(resource.RLIMIT_AS)[1]
    hard = 2*1024**3 if inherited_hard == resource.RLIM_INFINITY else min(inherited_hard, 2*1024**3)
    resource.setrlimit(resource.RLIMIT_AS, (min(256*MIB, hard), hard))
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--execute', action='store_true')
    parser.add_argument('--expected-plan-sha256', required=True)
    parser.add_argument('--worker', type=Path)
    parser.add_argument('--started', type=float)
    parser.add_argument('--supervision-started', type=float)
    args = parser.parse_args()
    if args.supervision_started is not None:
        if not 0 < args.supervision_started <= started:
            parser.error('invalid outer monotonic start')
        started = args.supervision_started
    if not args.execute:
        parser.error('actual runtime release is required; source preparation is not execution')
    if args.worker is not None:
        resource.setrlimit(resource.RLIMIT_AS, (hard, hard))
        return worker(args.worker, args.started, args.expected_plan_sha256)
    plan, checked = verify(args.expected_plan_sha256)
    helper = load('_actual_owned_cleanup', plan['cleanup_source'], checked)
    base = Path(plan['external_output_root'])
    if any(p.is_symlink() for p in (base, *base.parents)):
        raise RuntimeError('external output ancestor symlink')
    base.mkdir(exist_ok=True)
    if not (base/'.gitignore').exists():
        with (base/'.gitignore').open('x') as ignore:
            ignore.write('*\n!.gitignore\n')
    attempt = base/str(uuid.uuid4()); attempt.mkdir()
    receipt = {'status': 'pending', 'plan_sha256': args.expected_plan_sha256,
               'source_before': plan['source_sha256'], 'child_started': False, 'reference_access_by_supervisor': False}
    destination = attempt/'receipt.json'; write(destination, receipt)
    child = None; samples = []
    def interrupted(signum, frame):
        raise InterruptedError('owned actual supervisor interrupted')
    signal.signal(signal.SIGTERM, interrupted)
    signal.signal(signal.SIGINT, interrupted)
    try:
        with (base/'one-shot.claim').open('x') as claim:
            claim.write(attempt.name+'\n'); claim.flush(); os.fsync(claim.fileno())
        initial = resources(plan); samples.append(initial)
        if guard_reason(initial) is not None:
            raise RuntimeError('fresh resource admission failed: '+guard_reason(initial))
        libc = ctypes.CDLL(None, use_errno=True); enabled = ctypes.c_int()
        if libc.prctl(36, 1, 0, 0, 0) != 0 or libc.prctl(37, ctypes.byref(enabled), 0, 0, 0) != 0 or enabled.value != 1:
            raise RuntimeError('owned subreaper unavailable')
        argv = [plan['python'], '-B', str(Path(__file__).resolve()), '--execute', '--expected-plan-sha256',
                args.expected_plan_sha256, '--worker', str(attempt), '--started', str(started)]
        receipt['argv'] = argv
        env = dict(os.environ, OPENBLAS_NUM_THREADS='1', OMP_NUM_THREADS='1', MKL_NUM_THREADS='1',
                   NUMEXPR_NUM_THREADS='1', PYTHONDONTWRITEBYTECODE='1', TMPDIR=str(attempt))
        with (attempt/'worker.log').open('wb') as log:
            child = subprocess.Popen(argv, cwd=REPO, env=env, stdout=log, stderr=subprocess.STDOUT,
                                     start_new_session=True, preexec_fn=limits)
            receipt.update(child_started=True, child_pid=child.pid); write(destination, receipt)
            while child.poll() is None:
                current = resources(plan); samples.append(current)
                if time.monotonic()-started >= 280 or guard_reason(current, initial) is not None:
                    raise RuntimeError('work deadline/resource watcher failed: '+str(guard_reason(current, initial)))
                check_outputs(attempt)
                time.sleep(.5)
        receipt['child_exit'] = child.returncode
        if child.returncode != 0 or json.loads((attempt/'worker.json').read_text())['status'] != 'passed':
            raise RuntimeError('actual worker failed')
        verify(args.expected_plan_sha256)
        check_outputs(attempt)
        final = resources(plan); samples.append(final)
        if guard_reason(final, initial) is not None:
            raise RuntimeError('terminal resource guard failed: '+guard_reason(final, initial))
        receipt.update(status='passed', source_unchanged=True)
    except BaseException as error:
        receipt.update(status='failed', error_type=type(error).__name__, error=str(error))
    finally:
        if child is not None:
            receipt['cleanup'] = helper.cleanup(child, started+298)
            if not receipt['cleanup']['absent'] or receipt['cleanup']['initial_residue']:
                receipt['status'] = 'failed'
        receipt['resources'] = samples
        receipt['wall_s_lower_bound_before_publication'] = time.monotonic()-started
        if time.monotonic()-started >= 300:
            receipt['status'] = 'failed'
        write(destination, receipt)
        try:
            check_outputs(attempt)
            if receipt['status'] == 'passed':
                observed = resources(plan)
                if guard_reason(observed, initial) is not None:
                    receipt['postpublication_resource_observation'] = observed
                    raise RuntimeError('postpublication resource reserve failed')
        except RuntimeError:
            receipt.update(status='failed', final_output_or_resource_guard_failed=True)
            write(destination, receipt)
        print(json.dumps({'receipt': str(destination), 'sha256': sha(destination), 'status': receipt['status'],
                          'post_publication_wall_s_lower_bound': time.monotonic()-started}), flush=True)
    return 0 if receipt['status'] == 'passed' and time.monotonic()-started < 300 else 1


if __name__ == '__main__':
    raise SystemExit(main())
