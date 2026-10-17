"""MIT. One-shot authored session/registration controls; no pixels or app outputs."""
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

def sha(p):
    h = hashlib.sha256()
    with Path(p).open('rb') as f:
        for b in iter(lambda: f.read(M), b''): h.update(b)
    return h.hexdigest()

def resources():
    st = dict(row.split() for row in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
    ev = dict(row.split() for row in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
    def free(p):
        s = os.statvfs(p)
        return s.f_bavail*s.f_frsize
    used = sum(int(st[k]) for k in ('anon','shmem','kernel'))
    return {'conservative_bytes': used, 'forecast_bytes': used+(256+6144)*M,
            'OOM3': {k:int(ev[k]) for k in ('oom','oom_kill','oom_group_kill')},
            'tmp_free':free('/tmp'),'workspace_free':free('/workspace')}

def guard(sample):
    if sample['forecast_bytes'] >= 15*1024**3 or any(sample['OOM3'].values()): raise RuntimeError('forecast-or-OOM')
    if sample['tmp_free'] < 512*M or sample['workspace_free'] < 128*M: raise RuntimeError('disk-floor')
    if time.monotonic()-START >= 30: raise TimeoutError('whole30s')

def group_rows(group):
    rows = []
    for p in Path('/proc').iterdir():
        if not p.name.isdigit(): continue
        try:
            f = (p/'stat').read_text().rsplit(') ',1)[1].split()
            if int(f[2]) == group:
                stat = dict(line.split(':',1) for line in (p/'status').read_text().splitlines() if ':' in line)
                rss = int(stat.get('VmRSS','0 kB').split()[0])*1024
                rows.append({'pid':int(p.name),'start':f[19],'state':f[0],'rss_bytes':rss})
        except (FileNotFoundError, ProcessLookupError): pass
    return rows

def main():
    plan_path = H/'plan.json'
    if len(sys.argv) != 3 or sys.argv[1] != '--execute-plan-sha256' or sha(plan_path) != sys.argv[2]: raise ValueError('explicit-frozen-plan-required')
    plan = json.loads(plan_path.read_text())
    def verify():
        if sha(plan_path) != sys.argv[2]: raise ValueError('plan-drift')
        for path,pin in plan['pins'].items():
            p=Path(path)
            if str(p.resolve()) != pin['realpath'] or p.stat().st_size != pin['bytes'] or sha(p) != pin['sha256']: raise ValueError('source-or-tool-drift:'+path)
    def interrupted(signum,_): raise TimeoutError('signal:'+str(signum))
    for sig in (signal.SIGTERM,signal.SIGINT,signal.SIGALRM): signal.signal(sig,interrupted)
    signal.setitimer(signal.ITIMER_REAL,max(.001,30-(time.monotonic()-START)))
    verify(); before=resources(); guard(before)
    output=Path(plan['output'])
    if output.exists() or any(p.is_symlink() for p in output.parents): raise ValueError('fresh-nonsymlink-output-required')
    output.mkdir(mode=0o700)
    child=None; failure=None; identities={}; samples=[before]; remaining=[]; code=None
    env={'PATH':'/usr/bin:/bin','LANG':'C.UTF-8','TZ':'UTC','TMPDIR':str(output),'TMP':str(output),'TEMP':str(output),'WALKTHU_VISUAL_FEATURES_PATH':'/workspace/scratch/indoor-runtime/experiments/visual-features'}
    launched=None; reaped=None
    try:
        with (output/'tap.txt').open('xb') as tap:
            launched=time.monotonic()
            child=subprocess.Popen(plan['argv'],cwd=H,env=env,stdout=tap,stderr=subprocess.STDOUT,start_new_session=True)
            while child.poll() is None:
                sample=resources(); samples.append(sample); guard(sample)
                rows=group_rows(child.pid)
                for row in rows: identities[(row['pid'],row['start'])]=row
                if sum(row['rss_bytes'] for row in rows) > 256*M: raise RuntimeError('sampled-owned-RSS256MiB')
                if (output/'tap.txt').stat().st_size >= M: raise RuntimeError('TAP1MiB')
                if time.monotonic()-launched >= 20: raise TimeoutError('test20s')
                time.sleep(.1)
            code=child.wait(timeout=.1); reaped=time.monotonic()
            if reaped-launched >= 20: raise TimeoutError('late-test')
    except BaseException as error:
        failure=type(error).__name__+':'+str(error)[:160]
    finally:
        if child is not None:
            if child.poll() is None:
                os.killpg(child.pid,signal.SIGTERM)
                try: child.wait(timeout=2)
                except subprocess.TimeoutExpired: os.killpg(child.pid,signal.SIGKILL); child.wait(timeout=2)
            remaining=group_rows(child.pid)
            if remaining:
                os.killpg(child.pid,signal.SIGTERM); time.sleep(.1); remaining=group_rows(child.pid)
    counts={}; held=False
    try:
        verify(); held=True; after=resources(); samples.append(after); guard(after)
        text=(output/'tap.txt').read_text()
        for key in ('tests','pass','fail','cancelled','skipped','todo'):
            match=re.findall(r'^# '+key+r' (\d+)$',text,re.M)
            if len(match)==1: counts[key]=int(match[0])
        if sum(p.stat().st_size for p in output.iterdir()) >= 2*M: raise ValueError('whole-output2MiB')
    except BaseException as error:
        failure=failure or type(error).__name__+':'+str(error)[:160]
    passed=code==0 and failure is None and held and not remaining and counts=={'tests':40,'pass':40,'fail':0,'cancelled':0,'skipped':0,'todo':0}
    result={'schema':'walkthu-camera-local-source-controls/v1','status':'passed' if passed else 'failed',
            'plan_sha256':sys.argv[2],'counts':counts,'child_exit':code,'failure':failure,'source_held':held,
            'resource_samples':samples,'known_sampled_identities':list(identities.values()),'remaining_process_group':remaining,
            'child_launch_through_reaped_exit_s':reaped-launched if reaped is not None else None,
            'after_imports_through_prepublication_lower_bound_s':time.monotonic()-START,
            'whole_external_Bash_tool_exit_required':True,
            'limits':'authored local consumer lifecycle only; no React/native camera execution; sampled RSS/groups, not global cleanup or physical calibration'}
    (output/'receipt.json').write_text(json.dumps(result,indent=2)+'\n')
    guard(resources()); signal.setitimer(signal.ITIMER_REAL,0)
    print(json.dumps({'status':result['status'],'counts':counts,'output':str(output)}))
    return 0 if passed else 1

if __name__=='__main__': raise SystemExit(main())
