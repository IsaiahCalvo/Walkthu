"""MIT. One-shot live adapter + real producer authored controls. No app/data mount."""
import time
START = time.monotonic()
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys

H = Path(__file__).resolve().parent
M = 1024**2


def sha(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda: stream.read(M), b''): h.update(block)
    return h.hexdigest()


def process_row(pid):
    path = Path('/proc')/str(pid)
    fields = (path/'stat').read_text().rsplit(') ', 1)[1].split()
    status = dict(line.split(':', 1) for line in (path/'status').read_text().splitlines() if ':' in line)
    return {'pid': int(pid), 'start': fields[19], 'group': int(fields[2]), 'state': fields[0],
            'rss_bytes': int(status.get('VmRSS', '0 kB').split()[0])*1024}


def group_rows(group):
    rows = []; observed_self = False
    for path in Path('/proc').iterdir():
        if not path.name.isdigit(): continue
        try:
            row = process_row(path.name)
            if row['pid'] == os.getpid(): observed_self = True
            if row['group'] == group: rows.append(row)
        except (FileNotFoundError, ProcessLookupError): pass
    if not observed_self: raise RuntimeError('proc-observer-not-visible')
    return rows


def resources():
    stat = dict(row.split() for row in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
    events = dict(row.split() for row in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
    def free(path):
        value = os.statvfs(path)
        return value.f_bavail*value.f_frsize
    used = sum(int(stat[key]) for key in ('anon', 'shmem', 'kernel'))
    return {'conservative_bytes': used, 'forecast_bytes': used+(256+3072+256)*M,
            'OOM3': {key: int(events[key]) for key in ('oom', 'oom_kill', 'oom_group_kill')},
            'tmp_free': free('/tmp'), 'workspace_free': free('/workspace'),
            'sample_s_from_start': time.monotonic()-START}


def guard(sample):
    if sample['forecast_bytes'] >= 15*1024**3 or any(sample['OOM3'].values()): raise RuntimeError('forecast-or-OOM')
    if sample['tmp_free'] < 512*M or sample['workspace_free'] < 128*M: raise RuntimeError('disk-floor')
    if time.monotonic()-START >= 45: raise TimeoutError('whole45s')


def prerequisite(plan):
    p = plan['actual28']; proof = json.loads(Path(p['completed']).read_text())
    old = json.loads(Path(p['plan']).read_text()); tool = json.loads(Path(p['tool']).read_text())
    owner = json.loads(Path(p['owner']).read_text())
    if proof['schema'] != 'walkthu-streaming-map-third-view-controls-completed/v1' or proof['status'] != 'PASSED28-authored-only': raise ValueError('actual28-proof')
    if proof['actual_counts'] != {'tests':28,'pass':28,'fail':0,'cancelled':0,'skipped':0,'todo':0}: raise ValueError('actual28-counts')
    if not all(proof[key] is True for key in ('source_pre_held','source_post_held','source_unchanged')): raise ValueError('actual28-source')
    if proof['actual_tool_exit'] != 0 or tool['actual_tool_exit'] != 0 or tool['actual_bash_wall_s'] >= 120: raise ValueError('actual28-tool')
    terminal = tool['outer_result']; publication = terminal['publication']
    if terminal['status'] != 'passed' or terminal['actual_inner_exit'] != 0 or terminal['publisher_exit'] != 0 or terminal['final_owned'] != []: raise ValueError('actual28-terminal')
    if publication['receipt'] != p['owner'] or publication['sha256'] != plan['pins'][p['owner']]['sha256'] or publication['job_passed'] is not True or publication['inner_receipt_verified'] is not True: raise ValueError('actual28-owner-join')
    if owner['job_exit'] != 0 or owner['job_passed'] is not True or owner['inner_receipt_verified'] is not True: raise ValueError('actual28-owner')
    if owner['inner_receipt'] != p['worker'] or owner['inner_receipt_sha256'] != plan['pins'][p['worker']]['sha256']: raise ValueError('actual28-worker-hash')
    worker = json.loads(Path(p['worker']).read_text())
    if worker['status'] != 'passed' or worker['child_exit'] != 0 or worker['source_unchanged'] is not True: raise ValueError('actual28-worker')
    if any(terminal[name]['remaining'] for name in ('job_cleanup','publication_cleanup')): raise ValueError('actual28-cleanup')
    if tool['plan_sha256'] != sha(p['plan']) or proof['plan_sha256'] != tool['plan_sha256']: raise ValueError('actual28-plan')
    for path in p['unchanged_runtime_modules']:
        if plan['pins'][path] != old['pins'][path]: raise ValueError('actual28-runtime-source-join')
    if len(p['unchanged_runtime_modules']) != 14: raise ValueError('actual28-14-runtime-modules')


def main():
    plan_path = H/'plan.json'
    if len(sys.argv) != 3 or sys.argv[1] != '--execute-plan-sha256' or sha(plan_path) != sys.argv[2]: raise ValueError('explicit-frozen-plan-required')
    plan = json.loads(plan_path.read_text())
    def verify():
        if sha(plan_path) != sys.argv[2]: raise ValueError('plan-drift')
        if any(Path(path).exists() or Path(path).is_symlink() for path in plan['input_resolution_absence_guards']): raise ValueError('input-resolution-shadow')
        for path, pin in plan['pins'].items():
            p = Path(path)
            if str(p.resolve()) != pin['realpath'] or p.stat().st_size != pin['bytes'] or sha(p) != pin['sha256']: raise ValueError('source-or-tool-drift')
    def interrupted(signum, _): raise TimeoutError('signal:'+str(signum))
    for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGALRM): signal.signal(sig, interrupted)
    signal.setitimer(signal.ITIMER_REAL, max(.001, 45-(time.monotonic()-START)))
    if sorted(os.sched_getaffinity(0)) != [2]: raise ValueError('CPU2-required')
    verify(); prerequisite(plan); before = resources(); guard(before)
    output = Path(plan['output'])
    if output.exists() or any(p.is_symlink() for p in output.parents): raise ValueError('fresh-nonsymlink-output-required')
    if before['workspace_free'] < 160*M: raise ValueError('prospective-output-plus-reserve')
    output.mkdir(mode=0o700); (output/'tmp').mkdir(); (output/'node-cache').mkdir()
    env = {'PATH':'/usr/bin:/bin','LANG':'C.UTF-8','TZ':'UTC','TMPDIR':str(output/'tmp'),
           'TMP':str(output/'tmp'),'TEMP':str(output/'tmp'),'NODE_COMPILE_CACHE':str(output/'node-cache'),
           'WALKTHU_VISUAL_FEATURES_PATH':plan['visual_features_path']}
    child = None; failure = None; identities = {}; samples = [before]; remaining = None; code = None
    launched = None; reaped = None; peak_rss = 0; runner_identity = process_row(os.getpid())
    try:
        with (output/'tap.txt').open('xb') as tap:
            launched = time.monotonic()
            child = subprocess.Popen(plan['argv'], cwd=H, env=env, stdout=tap, stderr=subprocess.STDOUT, start_new_session=True)
            while True:
                sample = resources(); samples.append(sample); guard(sample)
                rows = group_rows(child.pid)
                for row in rows: identities[(row['pid'],row['start'])] = row
                peak_rss = max(peak_rss, sum(row['rss_bytes'] for row in rows)+process_row(os.getpid())['rss_bytes'])
                if peak_rss > 256*M: raise RuntimeError('sampled-runner-plus-owned-RSS256MiB')
                if (output/'tap.txt').stat().st_size >= M: raise RuntimeError('TAP1MiB')
                if time.monotonic()-launched >= 35: raise TimeoutError('test35s')
                if child.poll() is not None: break
                time.sleep(.1)
            code = child.wait(timeout=.1); reaped = time.monotonic()
            if reaped-launched >= 35: raise TimeoutError('late-test')
    except BaseException as error:
        failure = type(error).__name__  # Diagnostic text is never read from a thrown object.
    finally:
        if child is not None:
            try:
                for sig in (signal.SIGTERM, signal.SIGKILL):
                    if child.poll() is None or group_rows(child.pid):
                        try: os.killpg(child.pid, sig)
                        except ProcessLookupError: pass
                        try: child.wait(timeout=1)
                        except subprocess.TimeoutExpired: pass
                    remaining = group_rows(child.pid)
                    if child.poll() is not None and not remaining: break
                if child.poll() is None: failure = failure or 'UnreapedDirectChild'
            except BaseException as error: failure = failure or type(error).__name__
    counts = {}; held = False; after = None
    try:
        verify(); held = True; after = resources(); samples.append(after); guard(after)
        tap = (output/'tap.txt').read_text()
        for key in ('tests','pass','fail','cancelled','skipped','todo'):
            matches = re.findall(r'^# '+key+r' (\d+)$', tap, re.M)
            if len(matches) == 1: counts[key] = int(matches[0])
        if sum(p.stat().st_size for p in output.rglob('*') if p.is_file()) >= 16*M: raise ValueError('whole-output16MiB')
    except BaseException as error: failure = failure or type(error).__name__
    passed = code == 0 and failure is None and held and bool(identities) and not remaining and counts == {'tests':45,'pass':45,'fail':0,'cancelled':0,'skipped':0,'todo':0}
    result = {'schema':'walkthu-owned-live45-controls/v1','status':'passed' if passed else 'failed',
              'plan_sha256':sys.argv[2],'counts':counts,'child_exit':code,'failure':failure,'source_held':held,
              'actual28_runtime14_join_checked':True,'resource_samples':samples,'runner_identity':runner_identity,
              'known_sampled_identities':list(identities.values()),'remaining_process_group':remaining,
              'sampled_peak_runner_plus_owned_RSS_bytes':peak_rss,
              'child_launch_through_reaped_exit_s':reaped-launched if reaped is not None else None,
              'after_import_time_through_prepublication_lower_bound_s':time.monotonic()-START,
              'whole_external_Bash_tool_exit_required':True,
              'limits':'45 authored tests only; .1s sampled RSS/groups, not an enforced RSS quota or Android/phone/calibration qualification'}
    try:
        (output/'receipt.json').write_text(json.dumps(result,indent=2)+'\n')
        guard(resources()); verify(); guard(resources())
    except BaseException as error:
        result['status'] = 'failed'; result['failure'] = result['failure'] or type(error).__name__
        try: (output/'receipt.json').write_text(json.dumps(result,indent=2)+'\n')
        except BaseException: pass
        passed = False
    signal.setitimer(signal.ITIMER_REAL, 0)
    print(json.dumps({'status':result['status'],'counts':counts,'output':str(output)}))
    if time.monotonic()-START >= 45: return 1
    return 0 if passed else 1


if __name__ == '__main__': raise SystemExit(main())
