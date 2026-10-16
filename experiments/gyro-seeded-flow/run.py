"""MIT. Separate bounded offline comparison, never an app/live qualification."""
import argparse
import ctypes
import hashlib
import json
import os
from pathlib import Path
import signal
import resource
import subprocess
import time
import uuid
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent.parent/'basalt-iteration-budget'))
from configuration import prepare

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
METHODS = ('baseline16', 'gyro16')
COUNTS = {'nominal': 201, 'prefix': 101, 'empty': 1, 'frozen': 2}
HOST_FIELDS = {'emission_steady_ns', 'receipt_steady_ns', 'emissionSteadyNs', 'receiptSteadyNs'}


def sha(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as source:
        for chunk in iter(lambda: source.read(65536), b''):
            digest.update(chunk)
    return digest.hexdigest()


def verify(plan):
    result = {}
    for pin in plan['sources'] + list(plan['runtime'].values()):
        path = Path(pin['path'])
        if not path.is_file() or str(path.resolve()) != pin['realpath'] or path.stat().st_size != pin['bytes'] or sha(path) != pin['sha256']:
            raise ValueError('declared-input-identity')
        result[str(path)] = {'bytes': pin['bytes'], 'sha256': pin['sha256']}
    return result


def logical(value):
    if isinstance(value, list):
        return [logical(item) for item in value]
    if isinstance(value, dict):
        return {key: logical(item) for key, item in value.items() if key not in HOST_FIELDS}
    return value


def rows(path, expected):
    if path.is_symlink() or path.stat().st_size > 32*1024*1024:
        raise ValueError('bounded-regular-raw-file')
    with path.open() as source:
        count = 0
        for line in source:
            if len(line.encode()) > 1024*1024 or count >= expected:
                raise ValueError('raw-record-cap')
            value = json.loads(line, parse_constant=lambda _: (_ for _ in ()).throw(ValueError('nonfinite-json')))
            if value['input']['source_camera_index'] != count:
                raise ValueError('exact-row-order')
            count += 1
            yield value
        if count != expected:
            raise ValueError('missing-raw-denominator')


def compare(nominal, prefix):
    prefix_rows = iter(rows(prefix, 101))
    matched = 0
    first_difference = None
    # Consume ALL201/101 rows, so matching a truncated prefix cannot pass.
    for index, actual in enumerate(rows(nominal, 201)):
        if index < 101:
            other = next(prefix_rows)
            if logical(actual) != logical(other):
                if first_difference is None:
                    first_difference = index
            else:
                matched += 1
    try:
        next(prefix_rows)
        raise ValueError('extra-prefix-row')
    except StopIteration:
        pass
    return {'expected_prefix': 101, 'matched': matched, 'first_difference_index': first_difference,
            'passed': matched == 101, 'excluded_fields': sorted(HOST_FIELDS),
            'input_and_source_clock_pose_graph_solver_candidates_compared': True}


def children():
    result = []
    for path in Path('/proc').iterdir():
        if not path.name.isdecimal():
            continue
        try:
            fields = dict(line.split(':', 1) for line in (path/'status').read_text().splitlines() if ':' in line)
            if int(fields['PPid']) == os.getpid():
                result.append(int(path.name))
        except (FileNotFoundError, ProcessLookupError):
            pass
    return result


def reap():
    while True:
        try:
            pid, _status = os.waitpid(-1, os.WNOHANG)
            if not pid:
                return
        except ChildProcessError:
            return


def clean(child):
    # This fresh subreaper creates only the current case. Its current children
    # are owned, including a producer adopted after a failed Node process.
    if child is not None and child.poll() is None:
        os.killpg(child.pid, signal.SIGTERM)
        try:
            child.wait(timeout=1)
        except subprocess.TimeoutExpired:
            os.killpg(child.pid, signal.SIGKILL)
            child.wait(timeout=1)
    reap()
    for pid in children():
        try:
            os.kill(pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
    deadline = time.monotonic()+2
    while time.monotonic() < deadline:
        reap()
        if not children():
            return []
        time.sleep(.02)
    return children()


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument('--plan', default=str(HERE/'plan.json'))
    cli.add_argument('--plan-sha256', required=True)
    cli.add_argument('--output', required=True)
    args = cli.parse_args()
    started = time.monotonic()
    folder = Path(args.output).resolve()
    allowed = Path('/tmp/walkthu-gyro-seeded-flow-external')
    if folder.parent != allowed or folder.exists() or any(p.is_symlink() for p in (allowed, *allowed.parents)):
        raise ValueError('fresh-dedicated-external-directory')
    folder.mkdir(parents=True)
    receipt = {'id': str(uuid.uuid4()), 'status': 'pending', 'passed': False, 'whole_cap_s': 600,
               'execution_cap_s': 590, 'affinity': [2], 'groundTruthRead': False,
               'cases': {f'{method}-{name}': {'status': 'not-executed', 'expected': count} for method in METHODS for name, count in COUNTS.items()},
               'prefix_comparisons': {method: {'status': 'not-executed'} for method in METHODS},
               'nativeQualifiedPositions': 0, 'liveLatencyQualified': False}
    save = lambda: (folder/'receipt.json').write_text(json.dumps(receipt, indent=2, allow_nan=False)+'\n')
    save()
    current = None
    child = None
    try:
        def deadline(_signum, _frame):
            raise TimeoutError('inclusive-execution-deadline')
        def interrupted(_signum, _frame):
            raise InterruptedError('caller-interrupted')
        signal.signal(signal.SIGTERM, interrupted)
        signal.signal(signal.SIGINT, interrupted)
        signal.signal(signal.SIGALRM, deadline)
        signal.alarm(590)
        os.sched_setaffinity(0, {2})
        if ctypes.CDLL(None).prctl(36, 1, 0, 0, 0) != 0:
            raise OSError('fresh-subreaper-required')
        receipt['actual_affinity'] = sorted(os.sched_getaffinity(0))
        if sha(args.plan) != args.plan_sha256:
            raise ValueError('caller-plan-identity')
        plan = json.loads(Path(args.plan).read_text())
        receipt['plan_sha256'] = args.plan_sha256
        receipt['source_before'] = verify(plan)
        if children():
            raise ValueError('fresh-supervisor-has-children')
        configuration = prepare(plan['runtime']['config']['path'], folder/'configuration')
        receipt['configuration_preparation'] = configuration
        for method in METHODS:
            for name, count in COUNTS.items():
                current = f'{method}-{name}'
                remaining = 590-(time.monotonic()-started)
                if remaining <= 5:
                    raise TimeoutError('cumulative-deadline')
                if sum(p.stat().st_size for p in folder.rglob('*') if p.is_file()) > 768*1024*1024:
                    raise ValueError('aggregate-external-byte-cap')
                stat = os.statvfs(folder)
                receipt['latest_disk_preflight'] = {'case': current, 'available_bytes': stat.f_bavail*stat.f_frsize,
                                                    'required_bytes': 2*1024**3}
                if stat.f_bavail*stat.f_frsize < 2*1024**3:
                    raise ValueError('disk-reserve')
                case = {'status': 'pending', 'expected': count}
                receipt['cases'][current] = case
                selected_name = 'variant-16-attempts.json' if method.endswith('16') else 'original-8-attempts.json'
                selected = folder/'configuration'/selected_name
                pin_file = folder/(current+'-runtime-pins.json')
                case_pins = {**plan['runtime'], 'selectedConfig': {'path': str(selected), 'sha256': sha(selected)}, 'captureAbiTape': True}
                pin_file.write_text(json.dumps(case_pins, indent=2)+'\n')
                case['configuration_sha256'] = sha(selected)
                case['maximum_optimizer_attempts'] = 16 if method.endswith('16') else 8
                command = [plan['runtime']['node']['path'], '--max-old-space-size=256', '--experimental-strip-types', str(HERE/'case.mjs'), method, name, str(folder/current), str(pin_file)]
                case['command'] = command
                save()
                before = time.monotonic()
                cap = min(remaining-4, {'nominal': 150, 'prefix': 100, 'empty': 35, 'frozen': 35}[name])
                with (folder/(current+'.log')).open('x') as output:
                    def limits():
                        resource.setrlimit(resource.RLIMIT_FSIZE, (32*1024*1024, 32*1024*1024))
                        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
                    child = subprocess.Popen(command, cwd=ROOT, env={**os.environ, 'PYTHONDONTWRITEBYTECODE': '1', 'OMP_NUM_THREADS': '1', 'OPENBLAS_NUM_THREADS': '1'},
                                             stdout=output, stderr=subprocess.STDOUT, start_new_session=True, preexec_fn=limits)
                    try:
                        case['exit_code'] = child.wait(timeout=cap)
                        case['timed_out'] = False
                    except subprocess.TimeoutExpired:
                        case['timed_out'] = True
                        case['exit_code'] = None
                if child.poll() is not None:
                    reap()
                    case['adopted_after_leader_exit'] = children()
                else:
                    case['adopted_after_leader_exit'] = []
                case['remaining_owned'] = clean(child)
                child = None
                case['wall_s'] = time.monotonic()-before
                summary_path = folder/current/'summary.json'
                if summary_path.exists():
                    case['summary'] = json.loads(summary_path.read_text())
                    case['summary_sha256'] = sha(summary_path)
                completed = case.get('exit_code') == 0 and not case['timed_out'] and not case['remaining_owned'] and not case['adopted_after_leader_exit'] and case.get('summary', {}).get('processed') == count and case.get('summary', {}).get('abiTape', {}).get('status') == 'completed-offline-source-comparison'
                if name in ('empty', 'frozen'):
                    completed = completed and case['summary']['candidates'] == 0 and case['summary']['sourceRejected'] == 1 and case['summary']['hostRetirement']['poisonedAbiReentry'] is False
                case['status'] = 'completed' if completed else 'failed'
                save()
                if case['remaining_owned']:
                    raise RuntimeError('owned-cleanup-failure')
        for method in METHODS:
            if all(receipt['cases'][f'{method}-{name}']['status'] == 'completed' for name in ('nominal', 'prefix')):
                receipt['prefix_comparisons'][method] = {'status': 'completed', **compare(folder/(method+'-nominal')/'raw.jsonl', folder/(method+'-prefix')/'raw.jsonl')}
        receipt['same_input_digests_across_methods'] = {}
        for name in COUNTS:
            digests = [receipt['cases'][f'{method}-{name}'].get('summary', {}).get('inputDigest') for method in METHODS]
            receipt['same_input_digests_across_methods'][name] = all(value is not None for value in digests) and len(set(digests)) == 1
        receipt['source_after'] = verify(plan)
        receipt['source_unchanged'] = receipt['source_before'] == receipt['source_after']
        receipt['passed'] = receipt['source_unchanged'] and all(receipt['same_input_digests_across_methods'].values()) and all(case['status'] == 'completed' for case in receipt['cases'].values()) and all(case.get('passed') is True for case in receipt['prefix_comparisons'].values())
        receipt['status'] = 'completed-offline-comparison' if receipt['passed'] else 'failed'
    except BaseException as error:
        receipt['status'] = 'failed'
        receipt['error_type'] = type(error).__name__
        # Retain our bounded static domain reasons without copying a possible
        # JSON exception/payload or unexpected public row into an aggregate.
        receipt['failure_reason'] = str(error) if str(error) in {
            'declared-input-identity', 'caller-plan-identity', 'fresh-supervisor-has-children',
            'cumulative-deadline', 'inclusive-execution-deadline', 'aggregate-external-byte-cap',
            'disk-reserve', 'owned-cleanup-failure'} else 'unclassified-error-no-raw-payload'
        if current and receipt['cases'][current]['status'] == 'pending':
            receipt['cases'][current]['status'] = 'failed'
    finally:
        signal.alarm(0)
        try:
            receipt['remaining_owned'] = clean(child)
        except BaseException as error:
            receipt['remaining_owned'] = None
            receipt['cleanup_error_type'] = type(error).__name__
        if 'source_before' in receipt:
            try:
                receipt['source_after'] = verify(plan)
                receipt['source_unchanged'] = receipt['source_before'] == receipt['source_after']
            except BaseException as error:
                receipt['source_unchanged'] = False
                receipt['post_identity_error_type'] = type(error).__name__
            if not receipt['source_unchanged']:
                receipt['passed'] = False
                receipt['status'] = 'failed'
        receipt['elapsed_s'] = time.monotonic()-started
        if receipt['remaining_owned'] is None or receipt['remaining_owned'] or receipt['elapsed_s'] > 600:
            receipt['passed'] = False
            receipt['status'] = 'failed'
        save()
    print(json.dumps({'status': receipt['status'], 'elapsed_s': receipt['elapsed_s'], 'output': str(folder)}))
    return 0 if receipt['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
