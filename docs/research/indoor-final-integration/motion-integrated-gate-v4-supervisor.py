"""Run the full app gate once; retain interruptions and distinguish zombies from live work."""
import ctypes
import hashlib
import json
import os
import pathlib
import signal
import subprocess
import sys
import time

root = pathlib.Path(sys.argv[1]).resolve()
out = root / 'docs/research/indoor-final-integration'
receipt = out / 'motion-integrated-gate-v4.json'
log = out / 'motion-integrated-gate-v4.log'
assert not receipt.exists() and not log.exists(), 'retain old attempts; choose a new identity'
# Reap children orphaned by npm wrappers instead of leaving them to container PID1.
subreaper = ctypes.CDLL(None, use_errno=True).prctl(36, 1, 0, 0, 0) == 0
assert subreaper, 'Linux child-subreaper setup failed before launching the gate'

def trees():
    return {path: subprocess.check_output(['git', 'rev-parse', f'HEAD:{path}'], cwd=root, text=True).strip()
            for path in ['apps', 'packages', 'package.json', 'package-lock.json']}

def members(group):
    found = []
    for entry in pathlib.Path('/proc').iterdir():
        if not entry.name.isdigit():
            continue
        try:
            line = (entry / 'stat').read_text()
            fields = line[line.rindex(')') + 2:].split()
            # The group covers npm descendants; subreaper adoption also exposes detached ones.
            if int(fields[2]) == group or int(fields[1]) == os.getpid():
                found.append({'pid': int(entry.name), 'state': fields[0], 'ppid': int(fields[1]),
                              'pgid': int(fields[2]), 'start_ticks': int(fields[19])})
        except (OSError, ValueError):
            continue
    return found

def source_clean():
    return subprocess.run(['git', 'diff', '--quiet', 'HEAD', '--', 'apps', 'packages', 'package.json', 'package-lock.json'], cwd=root).returncode == 0

def signal_group(group, sig):
    try:
        os.killpg(group, sig)
    except ProcessLookupError:
        pass

def signal_member(item, sig):
    try:
        raw = pathlib.Path(f"/proc/{item['pid']}/stat").read_text()
        fields = raw[raw.rindex(')') + 2:].split()
        if int(fields[19]) == item['start_ticks']:
            os.kill(item['pid'], sig)
    except (OSError, ValueError):
        pass

source = trees()
assert source_clean(), 'Commit app/packages/root dependency changes before the gate snapshot'
head = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip()
env = os.environ.copy()
env['VITEST_MAX_WORKERS'] = '1'
start = time.monotonic()
timed = False
with log.open('wb') as stream:
    child = subprocess.Popen(['npm', 'run', 'verify:lint'], cwd=root, env=env,
                             stdout=stream, stderr=subprocess.STDOUT, start_new_session=True)
    try:
        code = child.wait(timeout=2400)
    except subprocess.TimeoutExpired:
        timed = True
        signal_group(child.pid, signal.SIGTERM)
        try:
            code = child.wait(timeout=5)
        except subprocess.TimeoutExpired:
            signal_group(child.pid, signal.SIGKILL)
            code = child.wait(timeout=5)

original_members = members(child.pid)
# A leaked live process fails the supervisor even if subsequent cleanup succeeds.
original_live = [item for item in original_members if item['state'] != 'Z']
for item in original_live:
    signal_member(item, signal.SIGTERM)
cleanup_deadline = time.monotonic() + 5
while time.monotonic() < cleanup_deadline:
    try:
        while os.waitpid(-1, os.WNOHANG)[0]:
            pass
    except ChildProcessError:
        pass
    remaining = members(child.pid)
    if not remaining:
        break
    time.sleep(.05)
remaining = members(child.pid)
for item in remaining:
    if item['state'] != 'Z':
        signal_member(item, signal.SIGKILL)
post_trees = trees()
post_clean = source_clean()
result = {'schema': 'walkthu-motion-integrated-gate-v4', 'command': ['npm', 'run', 'verify:lint'],
          'environment_override': {'VITEST_MAX_WORKERS': '1'}, 'source_commit': head,
          'source_trees': source, 'post_source_trees': post_trees, 'source_trees_unchanged': source == post_trees and post_clean,
          'wall_cap_s': 2400, 'cleanup_grace_s': 5, 'process_group_id': child.pid,
          'elapsed_s': time.monotonic() - start, 'exit_code': code, 'timed_out': timed,
          'linux_child_subreaper': subreaper, 'original_members_after_exit': original_members,
          'original_live_members_after_exit': len(original_live), 'remaining_before_final_kill': remaining,
          'log_sha256': hashlib.sha256(log.read_bytes()).hexdigest(),
          'evidence_limits': ['Installed cloud dependencies; no device/hardware walk or physical positioning qualification.',
                              'Source is the integrated app/packages snapshot, not an earlier separately passing build.']}
receipt.write_text(json.dumps(result, indent=2) + '\n')
print(json.dumps(result))
raise SystemExit(1 if code or timed or original_live or remaining or source != post_trees or not post_clean else 0)
