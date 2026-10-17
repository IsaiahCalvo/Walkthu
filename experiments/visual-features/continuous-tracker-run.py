"""Bounded authored FAST/LK controls; no real trace or camera data."""
import hashlib
import json
import os
from pathlib import Path
import resource
import signal
import shutil
import subprocess
import time

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
NODE = Path('/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node')
PLAN = HERE / 'continuous-tracker-plan.json'
OUT = Path(os.environ['CONTINUOUS_TRACKER_EVIDENCE_DIR'])
MAX_RSS = 256 * 1024 * 1024
MAX_OUTPUT = 256 * 1024

def sha(path):
    value = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            value.update(chunk)
    return value.hexdigest()

def oom():
    return dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())

def epoch(pid):
    try:
        fields = Path(f'/proc/{pid}/stat').read_text().rsplit(')', 1)[1].split()
        return int(fields[19])
    except (FileNotFoundError, ProcessLookupError):
        return None

def group_members(pgid):
    found = []
    for directory in Path('/proc').iterdir():
        if not directory.name.isdigit():
            continue
        try:
            fields = (directory / 'stat').read_text().rsplit(')', 1)[1].split()
            if int(fields[2]) == pgid:
                found.append((int(directory.name), int(fields[19]), int(fields[21]) * os.sysconf('SC_PAGE_SIZE')))
        except (FileNotFoundError, ProcessLookupError):
            pass
    return found

started = time.monotonic()
OUT.mkdir(exist_ok=False)
plan = json.loads(PLAN.read_text())
assert plan['schema'] == 'continuous-feature-authored-controls-v1'
assert plan['ownRssBytes'] == MAX_RSS and plan['wholeSeconds'] == 45 and plan['workSeconds'] == 35
pins = [(Path(pin['path']) if pin['absolute'] else ROOT / pin['path'], pin['sha256']) for pin in plan['pins']]
assert all(sha(path) == digest for path, digest in pins), 'pre-source-pin-changed'
memory_before = int(Path('/sys/fs/cgroup/memory.current').read_text())
assert memory_before + MAX_RSS + plan['otherReservationBytes'] < 15 * 1024**3, 'resource-admission'
assert shutil.disk_usage('/tmp').free >= 512 * 1024**2, 'tmp-floor'
assert shutil.disk_usage(ROOT).free >= 128 * 1024**2, 'workspace-floor'
pre = oom()
outer_pid, outer_epoch = os.getpid(), epoch(os.getpid())
log_path = OUT / 'node.tap'
result = {'schema': plan['schema'], 'planSha256': sha(PLAN), 'sourcePreHeld': True,
          'outerPythonPid': outer_pid, 'outerPythonStartTicks': outer_epoch,
          'ownRssBoundBytes': MAX_RSS, 'otherReservationBytes': plan['otherReservationBytes'],
          'memoryCurrentBeforeBytes': memory_before, 'outputBoundBytes': MAX_OUTPUT, 'maximumSampleGapSeconds': 0,
          'peakObservedGroupRssBytes': 0, 'oomBefore': pre, 'reason': None}
seen = set()
proc = None
try:
    def limits():
        resource.setrlimit(resource.RLIMIT_FSIZE, (MAX_OUTPUT, MAX_OUTPUT))
        os.sched_setaffinity(0, {3})
    with log_path.open('wb') as log:
        proc = subprocess.Popen([str(NODE), '--max-old-space-size=96', '--test',
                                 'experiments/visual-features/continuous-tracker.test.js'],
                                cwd=ROOT, stdout=log, stderr=subprocess.STDOUT,
                                start_new_session=True, preexec_fn=limits)
        result['nodePid'] = proc.pid
        result['nodeStartTicks'] = epoch(proc.pid)
        last = time.monotonic()
        while proc.poll() is None:
            now = time.monotonic()
            result['maximumSampleGapSeconds'] = max(result['maximumSampleGapSeconds'], now - last)
            last = now
            members = group_members(proc.pid)
            seen.update((pid, ticks) for pid, ticks, _ in members)
            rss = sum(value for _, _, value in members)
            result['peakObservedGroupRssBytes'] = max(result['peakObservedGroupRssBytes'], rss)
            if (rss > MAX_RSS or now - started > 35 or log_path.stat().st_size >= MAX_OUTPUT or
                int(Path('/sys/fs/cgroup/memory.current').read_text()) >= 15 * 1024**3 or
                shutil.disk_usage('/tmp').free < 512 * 1024**2 or shutil.disk_usage(ROOT).free < 128 * 1024**2):
                result['reason'] = 'rss-or-work-or-output-bound'
                os.killpg(proc.pid, signal.SIGTERM)
                break
            time.sleep(.1)
        try:
            proc.wait(timeout=2)
        except subprocess.TimeoutExpired:
            os.killpg(proc.pid, signal.SIGKILL)
            proc.wait(timeout=2)
        # Node can exit before a child; terminate any remaining owned process group.
        if group_members(proc.pid):
            os.killpg(proc.pid, signal.SIGTERM)
            for _ in range(10):
                if not group_members(proc.pid):
                    break
                time.sleep(.1)
            if group_members(proc.pid):
                os.killpg(proc.pid, signal.SIGKILL)
        result['nodeExitCode'] = proc.returncode
finally:
    result['sourcePostHeld'] = all(sha(path) == digest for path, digest in pins)
    result['knownEpochs'] = [{'pid': pid, 'startTicks': ticks} for pid, ticks in sorted(seen)]
    result['knownEpochsRemaining'] = [{'pid': pid, 'startTicks': ticks} for pid, ticks in sorted(seen) if epoch(pid) == ticks]
    result['remainingGroup'] = group_members(proc.pid) if proc else []
    result['oomAfter'] = oom()
    result['elapsedSeconds'] = time.monotonic() - started
    result['tapSha256'] = sha(log_path) if log_path.exists() else None
    result['tapBytes'] = log_path.stat().st_size if log_path.exists() else None
    result['success'] = (result.get('nodeExitCode') == 0 and result['reason'] is None and
        result['sourcePostHeld'] and not result['knownEpochsRemaining'] and not result['remainingGroup'] and
        all(result['oomAfter'][key] == pre[key] for key in ('oom', 'oom_kill', 'oom_group_kill')) and
        result['elapsedSeconds'] <= 45)
    (OUT / 'receipt.json').write_text(json.dumps(result, indent=2) + '\n')
    print(json.dumps(result, sort_keys=True))
raise SystemExit(0 if result['success'] else 1)
