"""Bounded old-runtime RED diagnostic; the original failing result stays FAIL."""
import hashlib
import json
import os
from pathlib import Path
import resource
import re
import signal
import shutil
import subprocess
import time

from memory_accounting import MemoryEvidence, read_snapshot

ROOT = Path(os.environ['WALKTHU_CAMERA_RECOVERY_ROOT'])
HERE = Path(__file__).resolve().parent
NODE = Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
PLAN = Path(os.environ['WALKTHU_CAMERA_RECOVERY_PLAN'])
OUT = Path(os.environ['BROWSER_GAUGE_EVIDENCE_DIR'])
MAX_RSS = 512 * 1024 * 1024
MAX_OUTPUT = 256 * 1024

def sha(path):
    value = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            value.update(chunk)
    return value.hexdigest()

def aliases_held(plan):
    return all(Path(row['path']).is_symlink() and os.readlink(row['path']) == row['target'] for row in plan['aliases'])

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
assert plan['schema'] == 'browser-gauge-authored-runtime-controls-v1'
assert plan['expectedTests'] == 22
assert plan['testNamePattern'] == '^real LOST retires'
os.sched_setaffinity(0, set(plan['cpu']))
assert plan['ownRssBytes'] == MAX_RSS and plan['wholeSeconds'] == 60 and plan['workSeconds'] == 45
pins = [(Path(pin['path']) if pin['absolute'] else ROOT / pin['path'], pin['sha256']) for pin in plan['pins']]
assert all(sha(path) == digest for path, digest in pins), 'pre-source-pin-changed'
assert aliases_held(plan), 'pre-dependency-alias-changed'
memory_before = read_snapshot()
memory_evidence = MemoryEvidence(memory_before)
assert plan['memoryFloorBytes'] == 1024**3, 'inside-memory-floor-must-remain-1GiB'
assert plan['memoryAccounting'] == memory_before['accounting'], 'memory-accounting-plan-mismatch'
assert memory_before['conservativeAccountedBytes'] + MAX_RSS + plan['otherReservationBytes'] + plan['memoryFloorBytes'] < 15 * 1024**3, 'resource-admission'
assert shutil.disk_usage('/tmp').free >= 512 * 1024**2, 'tmp-floor'
assert shutil.disk_usage(ROOT).free >= 128 * 1024**2, 'workspace-floor'
pre = oom()
outer_pid, outer_epoch = os.getpid(), epoch(os.getpid())
log_path = OUT / 'node.tap'
result = {'schema': plan['schema'], 'planSha256': sha(PLAN), 'sourcePreHeld': True,
          'outerPythonPid': outer_pid, 'outerPythonStartTicks': outer_epoch, 'outerAffinityObserved': sorted(os.sched_getaffinity(0)),
          'ownRssBoundBytes': MAX_RSS, 'otherReservationBytes': plan['otherReservationBytes'],
          'memoryCurrentBeforeBytes': memory_before['memoryCurrentBytes'], 'outputBoundBytes': MAX_OUTPUT, 'maximumSampleGapSeconds': 0,
          'peakObservedCombinedRssBytes': 0, 'oomBefore': pre, 'reason': None}
seen = set()
proc = None
try:
    def limits():
        resource.setrlimit(resource.RLIMIT_FSIZE, (MAX_OUTPUT, MAX_OUTPUT))
        os.sched_setaffinity(0, set(plan['cpu']))
    with log_path.open('wb') as log:
        proc = subprocess.Popen([str(NODE), '--max-old-space-size=256', '--test', '--test-name-pattern=' + plan['testNamePattern'],
                                 'apps/web/src/components/viewer/indoor-tracking/browser-gauge/runtime.test.mjs'],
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
            rss = sum(value for _, _, value in members) + int(Path('/proc/self/statm').read_text().split()[1]) * os.sysconf('SC_PAGE_SIZE')
            result['peakObservedCombinedRssBytes'] = max(result['peakObservedCombinedRssBytes'], rss)
            memory_now = read_snapshot()
            memory_evidence.observe(memory_now)
            if (rss > MAX_RSS or now - started > 45 or log_path.stat().st_size >= MAX_OUTPUT or
                memory_now['conservativeAccountedBytes'] + plan['otherReservationBytes'] + plan['memoryFloorBytes'] >= 15 * 1024**3 or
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
    # Account-reader/pin exceptions must not leave owned children alive.
    if proc and group_members(proc.pid):
        os.killpg(proc.pid, signal.SIGTERM)
        deadline = time.monotonic() + 2
        while group_members(proc.pid) and time.monotonic() < deadline:
            time.sleep(.1)
        if group_members(proc.pid):
            os.killpg(proc.pid, signal.SIGKILL)
        try:
            proc.wait(timeout=2)
        except subprocess.TimeoutExpired:
            os.killpg(proc.pid, signal.SIGKILL)
            proc.wait(timeout=2)
    result['sourcePostHeld'] = all(sha(path) == digest for path, digest in pins)
    result['dependencyAliasesHeld'] = aliases_held(plan)
    result['knownEpochs'] = [{'pid': pid, 'startTicks': ticks} for pid, ticks in sorted(seen)]
    result['knownEpochsRemaining'] = [{'pid': pid, 'startTicks': ticks} for pid, ticks in sorted(seen) if epoch(pid) == ticks]
    result['remainingGroup'] = group_members(proc.pid) if proc else []
    memory_final = read_snapshot()
    memory_evidence.observe(memory_final)
    if memory_final['conservativeAccountedBytes'] + plan['otherReservationBytes'] + plan['memoryFloorBytes'] >= 15 * 1024**3:
        result['reason'] = result['reason'] or 'final-global-memory-floor'
    result['memoryEvidence'] = memory_evidence.receipt()
    result['oomAfter'] = oom()
    result['elapsedSeconds'] = time.monotonic() - started
    result['tapSha256'] = sha(log_path) if log_path.exists() else None
    result['tapBytes'] = log_path.stat().st_size if log_path.exists() else None
    tap_text = log_path.read_text() if log_path.exists() else ''
    tests_match = re.search(r'^# tests (\d+)$', tap_text, re.MULTILINE)
    pass_match = re.search(r'^# pass (\d+)$', tap_text, re.MULTILINE)
    fail_match = re.search(r'^# fail (\d+)$', tap_text, re.MULTILINE)
    result['testsReported'] = int(tests_match.group(1)) if tests_match else None
    result['testsPassed'] = int(pass_match.group(1)) if pass_match else None
    result['testsFailed'] = int(fail_match.group(1)) if fail_match else None
    result['exactExpectedCountsHeld'] = result['testsReported'] == plan['expectedTests'] and result['testsPassed'] == plan['expectedTests'] and result['testsFailed'] == 0
    result['success'] = (result['exactExpectedCountsHeld'] and result.get('nodeExitCode') == 0 and result['reason'] is None and
        result['sourcePostHeld'] and result['dependencyAliasesHeld'] and not result['knownEpochsRemaining'] and not result['remainingGroup'] and
        all(result['oomAfter'][key] == pre[key] for key in ('oom', 'oom_kill', 'oom_group_kill')) and
        result['elapsedSeconds'] <= 60)
    (OUT / 'receipt.json').write_text(json.dumps(result, indent=2) + '\n')
    print(json.dumps(result, sort_keys=True))
raise SystemExit(0 if result['success'] else 1)
