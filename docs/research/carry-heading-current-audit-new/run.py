"""Bounded authored panel RED/GREEN/lint, with unchanged physics and original inputs."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import resource
import shutil
import signal
import subprocess
import time

from memory_accounting import MemoryEvidence, read_snapshot

MIB = 1024**2
started = time.monotonic()
parser = argparse.ArgumentParser()
parser.add_argument('--execute', action='store_true', required=True)
parser.add_argument('--plan', type=Path, required=True)
parser.add_argument('--sha256', required=True)
parser.add_argument('--phase', choices=['red', 'green', 'lint'], required=True)
parser.add_argument('--output-directory', type=Path, required=True)
args = parser.parse_args()


def sha(path):
    value = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(MIB), b''):
            value.update(block)
    return value.hexdigest()


def epoch(pid):
    try:
        return int(Path(f'/proc/{pid}/stat').read_text().rsplit(')', 1)[1].split()[19])
    except (FileNotFoundError, ProcessLookupError):
        return None


def group_members(group):
    found = []
    for entry in Path('/proc').iterdir():
        if not entry.name.isdigit():
            continue
        try:
            fields = (entry/'stat').read_text().rsplit(')', 1)[1].split()
            if int(fields[2]) == group:
                found.append((int(entry.name), int(fields[19]), int(fields[21])*os.sysconf('SC_PAGE_SIZE')))
        except (FileNotFoundError, ProcessLookupError):
            pass
    return found


def oom():
    return dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())


def identity(path):
    stat = path.stat()
    return [stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns, stat.st_mode]


assert sha(args.plan) == args.sha256, 'plan-body-mismatch'
plan = json.loads(args.plan.read_text())
assert plan['schema'] == 'walkthu-carry-heading-order-boundary-frozen/v1'
assert plan['wholeSeconds'] == 40 and plan['workSeconds'] == 25 and plan['cpu'] == [0]
assert plan['globalBoundBytes'] == 15*1024*MIB and plan['memoryFloorBytes'] == 1024*MIB
assert plan['otherReservationBytes'] >= 0
phase = plan['phases'][args.phase]
assert phase['ownRssBytes'] == (512 if args.phase == 'lint' else 768)*MIB
out = args.output_directory.resolve()
assert not out.exists() and not out.is_relative_to(Path(plan['root'])), 'new-external-output-required'
out.mkdir()
log = out/'command.log'
result = {'schema': 'walkthu-carry-heading-order-boundary-result/v1', 'phase': args.phase,
          'planSha256': args.sha256, 'sourceHead': plan['sourceHead'],
          'outerPythonPid': os.getpid(), 'outerPythonStartTicks': epoch(os.getpid()),
          'success': False, 'sourcePreHeld': False, 'sourcePostHeld': False,
          'commandExitCode': None,
          'reason': None, 'samples': 0, 'maximumSampleGapSeconds': 0,
          'peakObservedCombinedRssBytes': 0, 'knownEpochsRemaining': [], 'remainingGroup': []}
memory = MemoryEvidence(read_snapshot())
before_oom = oom()
result['oomBefore'] = before_oom
seen = set()
proc = None


def pins_held():
    return all(identity(Path(pin['path'])) == pin['identity'] and sha(Path(pin['path'])) == pin['sha256'] for pin in plan['pins']) and all(
        Path(alias['path']).is_symlink() and str(Path(alias['path']).readlink()) == alias['target'] for alias in plan['aliases'])


def resource_ok(admission=False):
    current = read_snapshot()
    memory.observe(current)
    assert current['accounting'] == plan['memoryAccounting'], 'memory-accounting-changed'
    growth = phase['ownRssBytes'] if admission else 0
    return (current['conservativeAccountedBytes'] + growth + plan['otherReservationBytes'] + plan['memoryFloorBytes'] < plan['globalBoundBytes'] and
            shutil.disk_usage('/tmp').free >= 512*MIB and shutil.disk_usage(plan['root']).free >= 128*MIB)


def cache_bytes():
    return sum(path.stat().st_size for directory in plan['cachePaths'] if Path(directory).exists()
               for path in Path(directory).rglob('*') if path.is_file())


def stop_group():
    if not proc or not group_members(proc.pid):
        return
    try:
        os.killpg(proc.pid, signal.SIGTERM)
    except ProcessLookupError:
        return
    deadline = time.monotonic()+2
    while group_members(proc.pid) and time.monotonic() < deadline:
        time.sleep(.1)
    if group_members(proc.pid):
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
    try:
        proc.wait(timeout=2)
    except subprocess.TimeoutExpired:
        pass


try:
    result['sourcePreHeld'] = pins_held()
    assert result['sourcePreHeld'], 'source-precondition-failed'
    assert resource_ok(admission=True), 'joint-resource-admission-failed'
    assert cache_bytes() <= plan['cacheBytes'], 'preexisting-owned-cache-over-bound'
    env = dict(os.environ)
    env.pop('CARRY_HEADING_BASELINE_PANEL', None)
    env['NODE_OPTIONS'] = '--max-old-space-size='+('320' if args.phase == 'lint' else '640')
    env['TMPDIR'] = str(out/'tmp')
    Path(env['TMPDIR']).mkdir()
    if args.phase == 'red':
        env['CARRY_HEADING_BASELINE_PANEL'] = plan['baseline']

    def limits():
        resource.setrlimit(resource.RLIMIT_FSIZE, (16*MIB, 16*MIB))
        os.sched_setaffinity(0, set(plan['cpu']))

    with log.open('wb') as stream:
        proc = subprocess.Popen(phase['command'], cwd=phase['cwd'], env=env, stdout=stream, stderr=subprocess.STDOUT,
                                start_new_session=True, preexec_fn=limits)
        result['nodePid'], result['nodeStartTicks'] = proc.pid, epoch(proc.pid)
        result['command'] = phase['command']
        previous = time.monotonic()
        while True:
            now = time.monotonic()
            result['samples'] += 1
            result['maximumSampleGapSeconds'] = max(result['maximumSampleGapSeconds'], now-previous)
            previous = now
            members = group_members(proc.pid)
            seen.update((pid, ticks) for pid, ticks, _ in members)
            own = sum(rss for _, _, rss in members)+int(Path('/proc/self/statm').read_text().split()[1])*os.sysconf('SC_PAGE_SIZE')
            result['peakObservedCombinedRssBytes'] = max(result['peakObservedCombinedRssBytes'], own)
            if (own > phase['ownRssBytes'] or now-started > plan['workSeconds'] or log.stat().st_size > plan['outputBytes'] or
                    cache_bytes() > plan['cacheBytes'] or not resource_ok()):
                result['reason'] = 'runtime-resource-or-work-bound'
                stop_group()
                break
            if proc.poll() is not None:
                break
            time.sleep(.1)
        proc.wait(timeout=2)
        result['commandExitCode'] = proc.returncode
except BaseException as exc:
    result['reason'] = result['reason'] or type(exc).__name__+': '+str(exc)
finally:
    stop_group()
    try:
        result['sourcePostHeld'] = pins_held()
        assert resource_ok(), 'post-resource-floor'
    except BaseException as exc:
        result['reason'] = result['reason'] or type(exc).__name__+': '+str(exc)
    result['knownEpochs'] = [{'pid': pid, 'startTicks': ticks} for pid, ticks in sorted(seen)]
    result['knownEpochsRemaining'] = [{'pid': pid, 'startTicks': ticks} for pid, ticks in sorted(seen) if epoch(pid) == ticks]
    result['remainingGroup'] = group_members(proc.pid) if proc else []
    result['oomAfter'] = oom()
    result['memoryEvidence'] = memory.receipt()
    result['cacheBytes'] = cache_bytes()
    result['elapsedSeconds'] = time.monotonic()-started
    text = re.sub(r'\x1b\[[0-9;]*m', '', log.read_text()) if log.exists() else ''
    result['commandLogSha256'] = sha(log) if log.exists() else None
    result['commandLogBytes'] = log.stat().st_size if log.exists() else None
    # A RED must be the intended post-motion DOM failure in the selected case.
    # Import/config/startup failures and a missing initial arrow cannot qualify.
    if args.phase == 'red':
        expected = (result.get('commandExitCode') == 1 and 'withdraws the active arrow on rejected source-clock rollback and cannot revive that context' in text and
                    'validated source-clock rollback withdraws the current translation' in text and re.search(r'Tests\s+1 failed', text) is not None and
                    'Unhandled Errors' not in text and 'Failed to load' not in text)
    elif args.phase == 'green':
        expected = (result.get('commandExitCode') == 0 and re.search(r'Test Files\s+1 passed', text) is not None and
                    re.search(r'Tests\s+25 passed', text) is not None)
    else:
        expected = result.get('commandExitCode') == 0
    result['expectedCommandOutcomeHeld'] = expected
    result['success'] = bool(expected and result['reason'] is None and result['sourcePreHeld'] and result['sourcePostHeld'] and
        not result['knownEpochsRemaining'] and not result['remainingGroup'] and result['elapsedSeconds'] <= plan['wholeSeconds'] and
        result['commandLogBytes'] <= plan['outputBytes'] and result['cacheBytes'] <= plan['cacheBytes'] and
        all(result['oomAfter'][key] == before_oom[key] for key in ('oom', 'oom_kill', 'oom_group_kill')))
    (out/'receipt.json').write_text(json.dumps(result, indent=2)+'\n')
    print(json.dumps({key: result[key] for key in ['phase', 'success', 'reason', 'commandExitCode', 'elapsedSeconds', 'peakObservedCombinedRssBytes', 'sourcePreHeld', 'sourcePostHeld']}))
raise SystemExit(0 if result['success'] else 1)
