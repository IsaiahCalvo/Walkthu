"""Run unchanged verification or an explicit remaining stage with owned cleanup.

Individual stage receipts never establish a successful full verify:lint run.

Expected detached descendants are cleanup responsibility, not a changed npm exit.
Original residue remains evidence. Final unknown/live/zombie residue fails the gate.
SIGKILL/host loss cannot run Python cleanup; the fresh pending receipt remains.
"""
import argparse
import ctypes
import hashlib
import json
import os
import pathlib
import signal
import shutil
import subprocess
import sys
import time
import uuid

start = time.monotonic()
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('root')
parser.add_argument('--label', required=True)
parser.add_argument('--workers', type=int, choices=[1, 2, 3, 4], default=1)
parser.add_argument('--stage', choices=['full', 'mobile', 'shared-types', 'mobile-types', 'types', 'build', 'bundle-audit', 'client-bundle-audit'], default='full')
args = parser.parse_args()
if not args.label or len(args.label) > 64 or any(c not in 'abcdefghijklmnopqrstuvwxyz0123456789-_' for c in args.label):
    raise SystemExit('Use a bounded lowercase attempt label')
root = pathlib.Path(args.root).resolve()
out = root / 'docs/research/indoor-final-integration'
receipt = out / (args.label + '.json')
log = out / (args.label + '.log')
# Never replace a previous attempt, including pending or failed evidence.
if receipt.exists() or log.exists():
    raise SystemExit('Retain old attempts; choose a new gate identity')
out.mkdir(parents=True, exist_ok=True)
attempt = str(uuid.uuid4())
# Exclusive claim prevents two callers from replacing one another's fresh receipt.
with receipt.with_suffix('.claim').open('x') as claim:
    claim.write(attempt + '\n')
commands = {
    'full': ['npm', 'run', 'verify:lint'],
    'mobile': ['npm', 'run', 'test:mobile'],
    'shared-types': ['npm', 'run', 'typecheck', '-w', '@walkthrough/shared'],
    'mobile-types': ['npm', 'run', 'typecheck', '-w', '@walkthrough/mobile'],
    'types': ['npm', 'run', 'typecheck'],
    'build': ['npm', 'run', 'build'],
    'bundle-audit': ['npm', 'run', 'test:bundle-audit', '-w', '@walkthrough/web'],
    'client-bundle-audit': ['npm', 'run', 'audit:client-bundles', '-w', '@walkthrough/web'],
}
command = commands[args.stage]
source_paths = ['apps', 'packages', 'scripts', 'package.json', 'package-lock.json',
                'experiments/native-worker-vio', 'experiments/visual-features',
                'experiments/original-flow-native-runtime', 'experiments/basalt-frontend-pipeline',
                'experiments/public-worker-vio', 'experiments/go-webview-vio-bridge',
                'experiments/native-auxiliary-adapter',
                'experiments/basalt-generic-context', 'experiments/basalt-generic-native-worker',
                'experiments/basalt-native-quality']
metadata_deadline = start + 30
interrupt_signals = []
cleaning = False

class AttemptInterrupted(Exception):
    pass

def interrupted(number, _frame):
    if number not in interrupt_signals:
        interrupt_signals.append(number)
    if not cleaning:
        raise AttemptInterrupted(f'signal{number}')

def publish(value):
    temporary = receipt.with_suffix('.json.tmp')
    temporary.write_text(json.dumps(value, indent=2) + '\n')
    temporary.replace(receipt)

base = {'schema': 'walkthu-application-gate-v1', 'label': args.label, 'stage': args.stage, 'full_verification': args.stage == 'full', 'cpu_affinity': sorted(os.sched_getaffinity(0)), 'attempt': attempt,
        'command': command, 'environment_override': {'VITEST_MAX_WORKERS': str(args.workers)},
        'supervisor_sha256': None}
publish({**base, 'state': 'pending'})
signal.signal(signal.SIGTERM, interrupted)
signal.signal(signal.SIGINT, interrupted)

def git(*args):
    remaining = metadata_deadline - time.monotonic()
    if remaining <= 0:
        raise TimeoutError('Source metadata phase cap30s')
    return subprocess.check_output(['git', *args], cwd=root, text=True,
                                   timeout=remaining).strip()

def trees():
    return {path: git('rev-parse', f'HEAD:{path}') for path in source_paths}

def source_clean():
    # Untracked app inputs also cannot be attested by a committed tree/blob ID.
    return not git('status', '--porcelain', '--untracked-files=all', '--', *source_paths)

def members(group):
    found = []
    for entry in pathlib.Path('/proc').iterdir():
        if not entry.name.isdigit():
            continue
        try:
            fields = (entry / 'stat').read_text().rsplit(') ', 1)[1].split()
            if (group is not None and int(fields[2]) == group) or int(fields[1]) == os.getpid():
                found.append({'pid': int(entry.name), 'state': fields[0], 'ppid': int(fields[1]),
                              'pgid': int(fields[2]), 'start_ticks': int(fields[19])})
        except (OSError, ValueError):
            continue
    return found

def signal_group(group, sig):
    try:
        os.killpg(group, sig)
    except ProcessLookupError:
        pass

def signal_member(item, sig):
    try:
        fields = pathlib.Path(f"/proc/{item['pid']}/stat").read_text().rsplit(') ', 1)[1].split()
        if int(fields[19]) == item['start_ticks']:
            os.kill(item['pid'], sig)
    except (OSError, ValueError):
        pass

def reap():
    try:
        while os.waitpid(-1, os.WNOHANG)[0]:
            pass
    except ChildProcessError:
        pass

source, post_trees, head = {}, {}, None
post_clean, subreaper, timed = False, False, False
child, code, failure = None, None, None
execution_started, execution_elapsed = None, None
preflight_elapsed, postcheck_elapsed = None, None
original_members, remaining, final_members = [], [], None
cleanup_errors = []
env = os.environ.copy()
env['VITEST_MAX_WORKERS'] = str(args.workers)
try:
    base['supervisor_sha256'] = hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest()
    node = pathlib.Path(shutil.which('node') or '')
    node_version = subprocess.check_output([str(node), '--version'], text=True, timeout=5).strip()
    base['node_tool'] = {'path': str(node), 'version': node_version, 'sha256': hashlib.sha256(node.read_bytes()).hexdigest()}
    if not node_version.startswith('v22.'):
        raise RuntimeError('Final check must use repository CI Node22 major')
    subreaper = ctypes.CDLL(None, use_errno=True).prctl(36, 1, 0, 0, 0) == 0
    if not subreaper:
        raise RuntimeError('Linux child subreaper unavailable before gate launch')
    if not source_clean():
        raise RuntimeError('Commit app/packages/root dependency changes before the gate snapshot')
    source, head = trees(), git('rev-parse', 'HEAD')
    publish({**base, 'state': 'pending', 'source_commit': head, 'source_trees': source})
    with log.open('xb') as stream:
        preflight_finished = time.monotonic()
        preflight_elapsed = preflight_finished - start
        if preflight_elapsed > 30:
            raise TimeoutError('Actual preflight duration exceeded cap30s')
        execution_started = preflight_finished
        child = subprocess.Popen(command, cwd=root, env=env, stdout=stream,
                                 stderr=subprocess.STDOUT, start_new_session=True)
        publish({**base, 'state': 'running', 'source_commit': head, 'source_trees': source,
                 'process_group_id': child.pid})
        try:
            code = child.wait(timeout=max(.001, 3600 - (time.monotonic() - execution_started)))
        except subprocess.TimeoutExpired:
            timed = True
            raise
except Exception as error:
    failure = repr(error)
finally:
    cleaning = True
    if preflight_elapsed is None:
        preflight_elapsed = time.monotonic() - start
    if execution_started is not None:
        execution_elapsed = time.monotonic() - execution_started
    cleanup_started = time.monotonic()
    group = child.pid if child is not None else None
    try:
        original_members = members(group)
    except Exception as error:
        cleanup_errors.append(f'initial-scan: {error!r}')
    if child is not None:
        # A leader exiting must not hide surviving same-group descendants.
        try:
            signal_group(group, signal.SIGTERM)
            try:
                child.wait(timeout=5)
            except subprocess.TimeoutExpired:
                signal_group(group, signal.SIGKILL)
                child.wait(timeout=5)
        except Exception as error:
            cleanup_errors.append(f'leader: {error!r}')
        if code is None:
            code = child.poll()
    try:
        # Repeated scans also discover newly adopted detached descendants.
        cleanup_deadline = time.monotonic() + 5
        while time.monotonic() < cleanup_deadline:
            reap()
            remaining = members(group)
            if not remaining:
                break
            for item in remaining:
                if item['state'] != 'Z':
                    signal_member(item, signal.SIGTERM)
            time.sleep(.05)
        remaining = members(group)
        for item in remaining:
            if item['state'] != 'Z':
                signal_member(item, signal.SIGKILL)
        final_deadline = time.monotonic() + 1
        while time.monotonic() < final_deadline:
            reap()
            final_members = members(group)
            if not final_members:
                break
            for item in final_members:
                if item['state'] != 'Z':
                    signal_member(item, signal.SIGKILL)
            time.sleep(.05)
        final_members = members(group)
    except Exception as error:
        cleanup_errors.append(f'owned-sweep: {error!r}')
    cleanup_elapsed = time.monotonic() - cleanup_started

postcheck_started = time.monotonic()
metadata_deadline = postcheck_started + 30
log_sha256 = None
try:
    post_trees, post_clean = trees(), source_clean()
    if log.exists():
        digest = hashlib.sha256()
        with log.open('rb') as stream:
            while True:
                if time.monotonic() >= metadata_deadline:
                    raise TimeoutError('Source/log postcheck cap30s')
                chunk = stream.read(1024 * 1024)
                if not chunk:
                    break
                digest.update(chunk)
        log_sha256 = digest.hexdigest()
except Exception as error:
    failure = failure or f'postcheck: {error!r}'
postcheck_elapsed = time.monotonic() - postcheck_started
phase_within_caps = {
    'preflight': preflight_elapsed <= 30,
    'execution': execution_elapsed <= 3600 if execution_elapsed is not None else None,
    'cleanup': cleanup_elapsed <= 20,
    'postcheck': postcheck_elapsed <= 30,
}
phase_cap_failures = [name for name, within in phase_within_caps.items() if within is False]
if phase_cap_failures and failure is None:
    failure = 'phase-duration-cap-failed: ' + ', '.join(phase_cap_failures)
unchanged = source == post_trees and post_clean if source and post_trees else None
cleanup_complete = final_members == [] and not cleanup_errors and cleanup_elapsed <= 20
passed = code == 0 and not timed and not failure and not interrupt_signals and unchanged is True and cleanup_complete and not phase_cap_failures
result = {**base, 'state': 'finished', 'passed': passed, 'failure': failure,
          'source_commit': head, 'source_trees': source, 'post_source_trees': post_trees,
          'source_trees_unchanged': unchanged, 'execution_cap_s': 3600,
          'total_planned_phase_cap_s': 3680,
          'preflight_cap_s': 30, 'postcheck_cap_s': 30, 'cleanup_cap_s': 20,
          'process_group_id': child.pid if child is not None else None,
          'command_started': child is not None,
          'elapsed_s': time.monotonic() - start, 'execution_elapsed_s': execution_elapsed,
          'preflight_elapsed_s': preflight_elapsed, 'postcheck_elapsed_s': postcheck_elapsed,
          'phase_within_caps': phase_within_caps, 'phase_cap_failures': phase_cap_failures,
          'exit_code': code, 'timed_out': timed, 'interrupt_signals': interrupt_signals,
          'linux_child_subreaper': subreaper, 'cleanup_errors': cleanup_errors,
          'original_members_after_exit': original_members,
          'original_members_observation': 'command return or interruption, before owned cleanup',
          'original_live_members_after_exit': sum(item['state'] != 'Z' for item in original_members),
          'remaining_before_final_kill': remaining, 'remaining_after_cleanup': final_members,
          'cleanup_elapsed_s': cleanup_elapsed, 'cleanup_complete': cleanup_complete,
          'log_sha256': log_sha256,
          'evidence_limits': ['Installed cloud dependencies; no device/hardware walk or physical positioning qualification.',
                              'Source is the integrated app/packages and root dependency snapshot.',
                              'Bounded cleanup owns detached descendants; original residue is preserved separately from npm outcome.',
                              'SIGKILL/host loss can leave pending receipt; external cleanup remains required.']}
publish(result)
print(json.dumps(result))
raise SystemExit(0 if passed else 1)
