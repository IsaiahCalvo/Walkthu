"""Bounded diagnostic qualification owner; no provider output."""
import ctypes
import hashlib
import json
import os
from pathlib import Path
import re
import resource
import shutil
import signal
import subprocess
import sys
import time

from memory_accounting import MemoryEvidence, read_snapshot

started = time.monotonic()
plan_path, expected_sha, output_path = map(str, sys.argv[1:4])
raw = Path(plan_path).read_bytes()
if hashlib.sha256(raw).hexdigest() != expected_sha:
    raise ValueError('exact-plan-sha-required')
plan = json.loads(raw)
if plan['schema'] not in ('walkthu-public-observer-controls/v2','walkthu-public-observer-full905/v2') or plan['wholeSeconds'] not in (60,300):
    raise ValueError('fixed-bounded-protocol')
if plan['memoryFloorBytes'] != 1024**3 or plan['ownRssBytes'] not in (256*1024**2,512*1024**2):
    raise ValueError('fixed-reservations')
if plan['schema']=='walkthu-public-observer-full905/v2':
    proof=plan.get('controlsProof')
    if not isinstance(proof,dict):raise ValueError('actual-observer-controls-proof-required')
    body=Path(proof['path']).read_bytes()
    if hashlib.sha256(body).hexdigest()!=proof['sha256']:raise ValueError('exact-controls-proof')
    checked=json.loads(body)
    if checked.get('success') is not True or checked.get('planSha256')!=plan['requiredControlsPlanSha256']:raise ValueError('qualified-controls-required')
out = Path(output_path)
if not out.is_absolute():
    raise ValueError('absolute-output-required')
out.mkdir(exist_ok=False)
os.sched_setaffinity(0, set(plan['cpu']))
libc = ctypes.CDLL(None, use_errno=True)
if libc.prctl(36, 1, 0, 0, 0) != 0:
    raise OSError(ctypes.get_errno(), 'subreaper-required')


def sha(path):
    value = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            value.update(block)
    return value.hexdigest()


def pins_held():
    return all(Path(p['path']).resolve() == Path(p['realpath']) and Path(p['path']).stat().st_size == p['bytes'] and sha(p['path']) == p['sha256'] for p in plan['pins'])


def epoch(pid):
    try:
        return int(Path(f'/proc/{pid}/stat').read_text().rsplit(')', 1)[1].split()[19])
    except (OSError, ProcessLookupError):
        return None


def group(pgid):
    rows = []
    for directory in Path('/proc').iterdir():
        if not directory.name.isdigit():
            continue
        try:
            fields = (directory / 'stat').read_text().rsplit(')', 1)[1].split()
            if int(fields[2]) == pgid:
                rows.append((int(directory.name), int(fields[19]), int(fields[21]) * os.sysconf('SC_PAGE_SIZE')))
        except (OSError, ProcessLookupError):
            pass
    return rows


def reap():
    while True:
        try:
            pid, _ = os.waitpid(-1, os.WNOHANG)
            if pid == 0:
                break
        except ChildProcessError:
            break


def oom():
    return dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())


memory = MemoryEvidence(read_snapshot())
prior_oom = oom()
receipt = {'schema': plan['schema'], 'status': 'pending', 'planSha256': expected_sha,
           'ownerPid': os.getpid(), 'ownerEpoch': epoch(os.getpid()), 'ownerAffinity': sorted(os.sched_getaffinity(0)),
           'stages': [], 'peakObservedCombinedRssBytes': 0, 'knownEpochs': [], 'reason': None,
           'sourcePreHeld': False, 'sourcePostHeld': False, 'samplingLimit': 'RSS/epochs sampled; between-sample peaks/short-lived descendants may be missed.'}
(out / 'receipt.json').write_text(json.dumps(receipt) + '\n')
seen = set()
groups = []
proc = None
work_started = None
def interrupted(signum, frame):
    raise InterruptedError('owner-signal:'+str(signum))
signal.signal(signal.SIGTERM,interrupted)
signal.signal(signal.SIGINT,interrupted)
try:
    sample = read_snapshot()
    if sample['conservativeAccountedBytes'] + plan['ownReservationBytes'] + plan['otherReservationBytes'] + plan['memoryFloorBytes'] >= 15 * 1024**3:
        raise ValueError('strict-global-admission-refused')
    if not pins_held() or time.monotonic() - started > plan['sourcePreSeconds']:
        raise ValueError('pre-source-or-preparation-deadline')
    receipt['sourcePreHeld'] = True
    source = Path(plan['sourceRoot'])
    stages = [(c['name'], [arg.replace('{OUT}',str(out)) for arg in c['argv']]) for c in plan['commands']]
    env = os.environ.copy()
    for key in ('NODE_OPTIONS', 'NODE_PATH', 'NODE_COMPILE_CACHE', 'PYTHONPATH', 'PYTHONHOME', 'LD_PRELOAD'):
        env.pop(key, None)
    env.update(WALKTHU_FRONTEND_PLAN=plan_path, WALKTHU_FRONTEND_OUTPUT=str(out), WALKTHU_PUBLIC_FRONTEND_DIAGNOSTICS=str(out/'frontend-observer.jsonl'), PYTHONDONTWRITEBYTECODE='1',
               NODE_DISABLE_COMPILE_CACHE='1', PYTHONSAFEPATH='1',
               OPENBLAS_NUM_THREADS='1', OMP_NUM_THREADS='1', MKL_NUM_THREADS='1', BLIS_NUM_THREADS='1')
    work_started = time.monotonic()
    for name, command in stages:
        at = time.monotonic()

        def limits():
            resource.setrlimit(resource.RLIMIT_FSIZE, (plan['perFileOutputBytes'],) * 2)

        log_path = out / (name + '.txt')
        with log_path.open('wb') as log:
            proc = subprocess.Popen(command, stdout=log, stderr=subprocess.STDOUT, env=env,
                                    start_new_session=True, preexec_fn=limits)
            groups.append(proc.pid)
            while proc.poll() is None:
                current = time.monotonic()
                members = group(proc.pid)
                seen.update((pid, ticks) for pid, ticks, _ in members)
                rss = sum(value for _, _, value in members) + int(Path('/proc/self/statm').read_text().split()[1]) * os.sysconf('SC_PAGE_SIZE')
                receipt['peakObservedCombinedRssBytes'] = max(receipt['peakObservedCombinedRssBytes'], rss)
                sample = read_snapshot()
                memory.observe(sample)
                output_bytes = sum(p.stat().st_size for p in out.rglob('*') if p.is_file())
                if (rss > plan['ownRssBytes'] or current - at > plan['stageSeconds'][name] or
                    current - work_started > plan['workSeconds'] or current - started > plan['wholeSeconds']-15 or
                    sample['conservativeAccountedBytes'] + plan['otherReservationBytes'] + plan['memoryFloorBytes'] >= 15 * 1024**3 or
                    output_bytes > plan['outputBytes']):
                    raise RuntimeError('live-stage-resource-bound:' + name)
                if shutil.disk_usage('/tmp').free < 512 * 1024**2 or shutil.disk_usage(plan['sourceRoot']).free < 128 * 1024**2:
                    raise RuntimeError('live-filesystem-floor')
                time.sleep(.05)
            proc.wait(timeout=2)
            if group(proc.pid):
                raise RuntimeError('stage-group-not-settled:' + name)
            receipt['stages'].append({'name': name, 'exitCode': proc.returncode, 'elapsedSeconds': time.monotonic() - at,
                                      'logSha256': sha(log_path)})
            if proc.returncode != 0:
                raise RuntimeError('stage-failed:' + name)
            if name == 'controls':
                log_body = log_path.read_text()
                if not all(re.search(pattern, log_body, re.MULTILINE) for pattern in (r'^# tests 8$', r'^# pass 8$', r'^# fail 0$')):
                    raise RuntimeError('exact-eight-observer-controls-required')
            reap()
    receipt['status'] = 'completed-diagnostic-qualification-not-phone-accuracy'
except BaseException as error:
    receipt['status'] = 'failed'
    receipt['reason'] = str(error)[:1000]
finally:
    cleanup_started=time.monotonic()
    signal.signal(signal.SIGTERM,signal.SIG_IGN)
    signal.signal(signal.SIGINT,signal.SIG_IGN)
    if proc and proc.poll() is None:
        os.killpg(proc.pid, signal.SIGTERM)
        try:
            proc.wait(timeout=2)
        except subprocess.TimeoutExpired:
            os.killpg(proc.pid, signal.SIGKILL)
            proc.wait(timeout=2)
    for pgid in groups:
        if group(pgid):
            os.killpg(pgid, signal.SIGKILL)
    reap()
    receipt['cleanupSeconds']=time.monotonic()-cleanup_started
    if receipt['cleanupSeconds']>plan['cleanupSeconds']:receipt['reason']=receipt['reason'] or 'cleanup-deadline'
    try:
        post_started=time.monotonic()
        receipt['sourcePostHeld'] = pins_held()
        receipt['sourcePostSeconds']=time.monotonic()-post_started
        if receipt['sourcePostSeconds']>plan['sourcePostSeconds']:receipt['reason']=receipt['reason'] or 'post-source-deadline'
    except (OSError, ValueError) as error:
        receipt['sourcePostHeld'] = False
        receipt['reason'] = receipt['reason'] or 'post-source-guard-error:' + type(error).__name__
    receipt['knownEpochs'] = [{'pid': pid, 'startTicks': ticks} for pid, ticks in sorted(seen)]
    receipt['knownEpochsRemaining'] = [{'pid': pid, 'startTicks': ticks} for pid, ticks in sorted(seen) if epoch(pid) == ticks]
    receipt['remainingGroups'] = [{'group': pgid, 'members': group(pgid)} for pgid in groups if group(pgid)]
    receipt['elapsedSeconds'] = time.monotonic() - started
    final_memory = read_snapshot()
    memory.observe(final_memory)
    if final_memory['conservativeAccountedBytes'] + plan['otherReservationBytes'] + plan['memoryFloorBytes'] >= 15 * 1024**3:
        receipt['reason'] = receipt['reason'] or 'final-global-memory-floor'
    receipt['memoryEvidence'] = memory.receipt()
    receipt['oomBefore'] = prior_oom
    receipt['oomAfter'] = oom()
    receipt['success'] = (receipt['status'].startswith('completed') and receipt['reason'] is None and receipt['sourcePostHeld'] and not receipt['knownEpochsRemaining']
                          and not receipt['remainingGroups'] and receipt['oomBefore'] == receipt['oomAfter'] and receipt['elapsedSeconds'] <= plan['wholeSeconds'])
    (out / 'receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')
    print(json.dumps({key: receipt[key] for key in ('status', 'reason', 'success', 'elapsedSeconds', 'peakObservedCombinedRssBytes')}))
raise SystemExit(0 if receipt['success'] else 1)
