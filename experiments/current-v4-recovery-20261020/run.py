# SPDX-License-Identifier: MIT
"""Bounded per-case process-group supervisor; incomplete output stays private."""
import hashlib
import json
import os
import pathlib
import signal
import subprocess
import sys
import time

start = time.monotonic()
plan_path = pathlib.Path(sys.argv[1])
body = plan_path.read_bytes()
assert hashlib.sha256(body).hexdigest() == sys.argv[2]
plan = json.loads(body)
assert plan['cpuAffinity'] == [1] and os.sched_getaffinity(0) == {1}
assert plan['maximumExecutionSeconds'] == 105 and plan['nodeHeapMiB'] == 512
manifest = json.loads(pathlib.Path(plan['closurePath']).read_text())
out = pathlib.Path(plan['output']); out.mkdir(mode=0o700)
events = lambda: {k: int(v) for k, v in (line.split() for line in pathlib.Path('/sys/fs/cgroup/memory.events').read_text().splitlines()) if k.startswith('oom')}
before = events()
assert int(pathlib.Path('/sys/fs/cgroup/memory.current').read_text()) + 1024**3 < 15 * 1024**3
child = None
failure = None
peak = 0
def group(pgid):
    found = []
    for entry in pathlib.Path('/proc').iterdir():
        if not entry.name.isdigit(): continue
        try:
            fields = (entry / 'stat').read_text().rsplit(')', 1)[1].split()
            if int(fields[2]) == pgid:
                found.append({'pid': int(entry.name), 'startTicks': int(fields[19]), 'rssBytes': int(fields[21]) * os.sysconf('SC_PAGE_SIZE')})
        except (OSError, ValueError, IndexError): pass
    return found
known = {}
try:
    with (out / 'stdout.txt').open('x') as stdout, (out / 'stderr.txt').open('x') as stderr:
        child = subprocess.Popen([manifest['node'], '--max-old-space-size=512', str(pathlib.Path(__file__).with_name('driver.mjs')), str(plan_path), sys.argv[2]],
                                 stdout=stdout, stderr=stderr, start_new_session=True)
        while True:
            members = group(child.pid)
            for member in members: known[(member['pid'], member['startTicks'])] = member
            peak = max(peak, sum(member['rssBytes'] for member in members))
            if peak > 1024**3: raise RuntimeError('own-RSS-limit')
            if int(pathlib.Path('/sys/fs/cgroup/memory.current').read_text()) >= 15 * 1024**3: raise RuntimeError('shared-memory-limit')
            if events() != before: raise RuntimeError('OOM-counter-change')
            if time.monotonic() - start > 105: raise RuntimeError('105-second-execution-deadline')
            if child.poll() is not None: break
            time.sleep(.1)
        if child.returncode != 0: raise RuntimeError('driver-nonzero')
except Exception as error:
    failure = str(error)
finally:
    if child is not None:
        if child.poll() is None or group(child.pid):
            try: os.killpg(child.pid, signal.SIGTERM)
            except ProcessLookupError: pass
            try: child.wait(timeout=3)
            except subprocess.TimeoutExpired: pass
        if group(child.pid):
            try: os.killpg(child.pid, signal.SIGKILL)
            except ProcessLookupError: pass
        try: child.wait(timeout=3)
        except subprocess.TimeoutExpired: failure = failure or 'child-not-reaped'
    remaining = [] if child is None else group(child.pid)
    if remaining: failure = failure or 'owned-group-remains'
    receipt = {'schema': 'walkthu-current-v4-recovery-run/v1', 'case': plan['case'], 'state': 'passed' if failure is None else 'failed',
               'failure': failure, 'exitCode': None if child is None else child.returncode,
               'elapsedSeconds': time.monotonic() - start, 'sampledChildGroupPeakRssBytes': peak,
               'knownProcessEpochs': list(known.values()), 'remainingGroup': remaining,
               'cpuAffinity': sorted(os.sched_getaffinity(0)), 'nodeHeapMiB': 512,
               'oomBefore': before, 'oomAfter': events(), 'planSha256': sys.argv[2],
               'supervisorSha256': hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest(),
               'limits': ['RSS/process sampling can miss peaks and short-lived identities.', 'No full OS/DSO attestation.']}
    (out / 'run-receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')
    print(json.dumps({k: receipt[k] for k in ['case', 'state', 'failure', 'exitCode', 'elapsedSeconds', 'sampledChildGroupPeakRssBytes']}))
raise SystemExit(0 if failure is None else 1)
