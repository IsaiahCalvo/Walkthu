"""Bound one real-viewer browser attempt; keep raw local exports outside Git."""
import argparse
import ctypes
import hashlib
import json
import os
import pathlib
import signal
import subprocess
import sys
import time
import urllib.request
import uuid

start = time.monotonic()
deadline = start + 540
parser = argparse.ArgumentParser()
parser.add_argument('root')
parser.add_argument('--scenario-script', choices=['experiments/page-link-owner-browser-check.cjs'])
arguments = parser.parse_args()
root = pathlib.Path(arguments.root).resolve()
attempt = str(uuid.uuid4())
external = root.parent / 'viewer-session-browser-external' / attempt
external.mkdir(parents=True, exist_ok=False)
subreaper = False
metadata_deadline = start + 120
interrupt_signals = []
cleaning = False
class AttemptInterrupted(Exception):
    pass
def interrupted(number, _frame):
    if number not in interrupt_signals:
        interrupt_signals.append(number)
    if not cleaning:
        raise AttemptInterrupted(f'signal{number}')
# Publish a fresh attempt before any source probe or child process.
def publish(value):
    pending = external / 'attempt.json.tmp'
    pending.write_text(json.dumps(value, indent=2) + '\n')
    pending.replace(external / 'attempt.json')
publish({'schema': 'walkthu-session-viewer-browser-attempt-v1', 'attempt': attempt,
         'state': 'pending', 'external_artifact_directory': str(external)})
signal.signal(signal.SIGTERM, interrupted)
signal.signal(signal.SIGINT, interrupted)
paths = ['apps', 'packages', 'package.json', 'package-lock.json',
         'scripts/check-indoor-runtime-browser.cjs', 'scripts/check-camera-observations-browser.cjs',
         'scripts/session-archive-browser-reader.cjs', 'scripts/check-indoor-session-viewer-browser.py']
if arguments.scenario_script:
    paths.append(arguments.scenario_script)
def git(*args):
    # Cold untracked-file enumeration can exceed five seconds on the cloud
    # filesystem. Charge it to the existing whole metadata phase deadline.
    return subprocess.check_output(['git', *args], cwd=root, text=True, timeout=max(.001, metadata_deadline - time.monotonic())).strip()
def source():
    return {p: git('rev-parse', f'HEAD:{p}') for p in paths}
def clean():
    return not git('status', '--porcelain', '--untracked-files=all', '--', *paths)
before, head = {}, None
env = os.environ.copy()
env.update(NEXT_PUBLIC_SUPABASE_URL='http://127.0.0.1:54321',
           NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY='sb_publishable_local_ui_fixture',
           WALKTHU_INDOOR_RUNTIME_URL='http://127.0.0.1:3057/dev/indoor-page-links/host',
           WALKTHU_PAGE_LINK_HOST_URL='http://127.0.0.1:3057/dev/indoor-page-links/host')
processes, commands = [], []
failure, original_members, remaining = None, [], []
cleanup_errors = []
post, post_clean = {}, False
def allowance(cap):
    return max(.001, min(cap, deadline - time.monotonic()))
def owned_members():
    groups = {p.pid for p in processes}
    found = []
    for entry in pathlib.Path('/proc').iterdir():
        if not entry.name.isdigit():
            continue
        try:
            line = (entry / 'stat').read_text()
            fields = line[line.rindex(')') + 2:].split()
            if int(fields[2]) in groups or int(fields[1]) == os.getpid():
                found.append({'pid': int(entry.name), 'state': fields[0], 'ppid': int(fields[1]),
                              'pgid': int(fields[2]), 'start_ticks': int(fields[19])})
        except (OSError, ValueError):
            pass
    return found

def signal_member(item, sig):
    try:
        line = pathlib.Path(f"/proc/{item['pid']}/stat").read_text()
        fields = line[line.rindex(')') + 2:].split()
        if int(fields[19]) == item['start_ticks']:
            os.kill(item['pid'], sig)
    except (OSError, ValueError):
        pass

def stop(process):
    try:
        os.killpg(process.pid, signal.SIGTERM)
    except ProcessLookupError:
        pass
    try:
        process.wait(timeout=5)
    except subprocess.TimeoutExpired:
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        process.wait(timeout=5)

try:
    subreaper = ctypes.CDLL(None, use_errno=True).prctl(36, 1, 0, 0, 0) == 0
    assert subreaper, 'Linux child subreaper unavailable'
    assert clean(), 'Commit app, package and browser inputs before the attempt'
    before, head = source(), git('rev-parse', 'HEAD')
    with (external / 'server.log').open('wb') as log:
        server = subprocess.Popen(['node', str(root / 'node_modules/next/dist/bin/next'), 'dev',
                                   '--port', '3057', '--hostname', '127.0.0.1'],
                                  cwd=root / 'apps/web', env=env, stdout=log,
                                  stderr=subprocess.STDOUT, start_new_session=True)
        processes.append(server)
    ready_deadline = min(deadline, time.monotonic() + 120)
    while True:
        if server.poll() is not None:
            raise RuntimeError('Next exited before readiness')
        if time.monotonic() >= ready_deadline:
            raise TimeoutError('Readiness cap120s')
        try:
            with urllib.request.urlopen(env['WALKTHU_INDOOR_RUNTIME_URL'],
                                        timeout=min(3, max(.001, ready_deadline - time.monotonic()))) as response:
                if response.status == 200:
                    break
        except AttemptInterrupted:
            raise
        except Exception:
            time.sleep(min(.5, max(0, ready_deadline - time.monotonic())))
    browser_commands = [(arguments.scenario_script, 'page-link-owner', 240)] if arguments.scenario_script else [
        ('check-indoor-runtime-browser.cjs', 'runtime', 240), ('check-camera-observations-browser.cjs', 'camera', 180)]
    for script, folder, cap in browser_commands:
        if time.monotonic() >= deadline:
            raise TimeoutError('Cumulative attempt cap540s')
        command = {'script': script, 'cap_s': cap, 'started_elapsed_s': time.monotonic() - start,
                   'exit_code': None, 'timed_out': False}
        commands.append(command)
        with (external / f'{folder}.log').open('wb') as log:
            worker_script = script if arguments.scenario_script else 'scripts/' + script
            worker = subprocess.Popen(['node', worker_script, str(external / folder)],
                                      cwd=root, env=env, stdout=log, stderr=subprocess.STDOUT,
                                      start_new_session=True)
            processes.append(worker)
            try:
                command['exit_code'] = worker.wait(timeout=allowance(cap))
            except subprocess.TimeoutExpired:
                command['timed_out'] = True
                raise
        command['finished_elapsed_s'] = time.monotonic() - start
        if command['exit_code']:
            raise RuntimeError(f'{script} exit{command["exit_code"]}')
except Exception as error:
    failure = repr(error)
finally:
    cleaning = True
    cleanup_started = time.monotonic()
    for process in reversed(processes):
        try:
            stop(process)
        except Exception as error:
            cleanup_errors.append(repr(error))
    original_members = owned_members()
    for item in original_members:
        if item['state'] != 'Z':
            signal_member(item, signal.SIGTERM)
    cleanup_deadline = time.monotonic() + 5
    while time.monotonic() < cleanup_deadline:
        try:
            while os.waitpid(-1, os.WNOHANG)[0]:
                pass
        except ChildProcessError:
            pass
        remaining = owned_members()
        if not remaining:
            break
        time.sleep(.05)
    for item in remaining:
        if item['state'] != 'Z':
            signal_member(item, signal.SIGKILL)
    # Preserve the pre-kill observation and separately observe actual post-kill state.
    final_deadline = time.monotonic() + 1
    while remaining and time.monotonic() < final_deadline:
        try:
            while os.waitpid(-1, os.WNOHANG)[0]:
                pass
        except ChildProcessError:
            pass
        if not owned_members():
            break
        time.sleep(.05)
    final_members = owned_members()
    cleanup_elapsed = time.monotonic() - cleanup_started
metadata_deadline = time.monotonic() + 30
try:
    post = source()
    post_clean = clean()
except Exception as error:
    failure = failure or f'postcheck: {error!r}'
cleanup_complete = not cleanup_errors and not final_members and cleanup_elapsed <= 40
# Detached owned workers can survive their dev-server leader. Their original
# state remains evidence; successful bounded retirement is cleanup's purpose.
passed = bool(commands) and all(c['exit_code'] == 0 and not c['timed_out'] for c in commands) and not failure and not interrupt_signals and bool(before) and before == post and post_clean and cleanup_complete
result = {'schema': 'walkthu-session-viewer-browser-attempt-v1', 'attempt': attempt,
          'source_commit': head, 'source_inputs': before, 'post_source_inputs': post,
          'source_unchanged': bool(before) and before == post and post_clean, 'elapsed_s': time.monotonic() - start,
          'execution_cap_s': 540, 'cleanup_cap_s': 40, 'postcheck_cap_s': 30,
          'commands': commands, 'failure': failure, 'state': 'finished', 'passed': passed,
          'preflight_cap_s': 120, 'cleanup_complete': cleanup_complete,
          'interrupt_signals': interrupt_signals, 'cleanup_errors': cleanup_errors,
          'linux_child_subreaper': subreaper,
          'original_members_after_stop': original_members, 'remaining_before_final_kill': remaining,
          'remaining_after_cleanup': final_members, 'cleanup_elapsed_s': cleanup_elapsed,
          'live_members_after_stop': sum(x['state'] != 'Z' for x in original_members),
          'external_artifact_directory': str(external),
          'evidence_limits': ['Authored XR/WebGL/Canvas/motion in actual Chromium viewer; no hardware accuracy.',
                              'Real browser IndexedDB, local archive and actual click-time engine diagnostics.',
                              'Native save picker disabled only by fixture; Blob/gzip download is the exercised path.']}
publish(result)
print(json.dumps(result))
raise SystemExit(0 if passed else 1)
