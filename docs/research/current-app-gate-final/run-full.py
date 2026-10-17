"""Finite full verify:lint in an independent checkout with independent source/dependency copies on existing /dev/shm.

Existing source supervisor and actual npm command are unchanged. This caller
adds the COMPLETE experiments import closure, installed-body guards, conservative
memory/OOM/disk observations, and scoped descendant ownership. No old generated
output is cut over, renamed, overwritten, or removed.
"""
import time
START = time.monotonic()
import argparse, ctypes, hashlib, json, os, signal, subprocess
from pathlib import Path

M = 1024**2
q = argparse.ArgumentParser()
q.add_argument('--plan', required=True, type=Path)
q.add_argument('--sha256', required=True)
a = q.parse_args()
raw = a.plan.read_bytes()
assert hashlib.sha256(raw).hexdigest() == a.sha256
p = json.loads(raw)
assert p['schema']=='walkthu-isolated-full-gate/v1' and p['release'] is True
assert p['command']==['npm','run','verify:lint'] and p['workers']==1
assert p['node_options']=='--max-old-space-size=2048'
assert p['own_future_bytes']==3*1024**3 and p['other_future_bytes']>=128*1024**2
root = Path(p['root']); out = Path(p['output'])
assert root.is_relative_to('/dev/shm') and out.is_relative_to('/dev/shm') and not out.exists()
out.mkdir(mode=0o700)
for directory in ['temp','cache','home']:(out/directory).mkdir()
os.sched_setaffinity(0,{1,2,3,4})
assert ctypes.CDLL(None,use_errno=True).prctl(36,1,0,0,0)==0
known = {}; groups = set(); samples = []; failure = None; child = None; code = None
interruptions=[]; cleaning=False

def interrupt(number, _frame):
    interruptions.append(number)
    if not cleaning: raise InterruptedError('owner signal '+str(number))

signal.signal(signal.SIGTERM,interrupt);signal.signal(signal.SIGINT,interrupt)

def sha(path):
    with Path(path).open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()

def sample(stage):
    s=dict(x.split()for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
    e=dict(x.split()for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
    r={'elapsed_s':time.monotonic()-START,'stage':stage,
       'conservative':sum(int(s[k])for k in ('anon','shmem','kernel')),
       'oom':{k:int(e[k])for k in ('oom','oom_kill','oom_group_kill')},
       'free':{f:os.statvfs(f).f_bavail*os.statvfs(f).f_frsize for f in ('/tmp','/workspace','/dev/shm')},
       'own_rss':sum(v['rss']for v in owned().values())+table()[os.getpid()]['rss']}
    samples.append(r)
    assert len(samples)<=4000 and not any(r['oom'].values())
    assert r['conservative']+p['other_future_bytes']+p['inside_margin_bytes']<15*1024**3
    assert r['own_rss']<p['own_future_bytes']
    assert r['free']['/tmp']>=512*M and r['free']['/workspace']>=128*M and r['free']['/dev/shm']>=512*M
    return r

def table():
    result={}
    for d in Path('/proc').glob('[0-9]*'):
        try:
            f=(d/'stat').read_text().rsplit(') ',1)[1].split()
            result[int(d.name)]={'start_ticks':f[19],'parent':int(f[1]),'group':int(f[2]),'state':f[0],'rss':int(f[21])*os.sysconf('SC_PAGE_SIZE')}
        except FileNotFoundError:pass
    return result

def owned():
    t=table(); selected={i for i,v in t.items()if v['parent']==os.getpid()or i in known and v['start_ticks']==known[i]['start_ticks']}
    while True:
        more={i for i,v in t.items()if v['parent']in selected}
        if more<=selected:break
        selected|=more
    for i in selected:known[i]=t[i];groups.add(t[i]['group'])
    return {i:t[i]for i in selected}

def guard():
    assert a.plan.read_bytes()==raw
    for pin in [*p['tools'].values(),p['installed_copy_receipt'],p['materialization_source_manifest']]:assert sha(pin['path'])==pin['sha256'],pin['path']
    data=Path(p['source_manifest']['path']).read_bytes()
    assert hashlib.sha256(data).hexdigest()==p['source_manifest']['sha256']
    for r in json.loads(data):assert sha(root/r['path'])==r['sha256'],r['path']
    d=Path(p['dependencies']['path']).read_bytes()
    assert hashlib.sha256(d).hexdigest()==p['dependencies']['sha256']
    dependency=json.loads(d)
    for r in dependency['files']:
        current=Path(r['target']).stat()
        assert all(getattr(current,k)==v for k,v in r['stat'].items()),r['target']
        assert sha(r['target'])==r['sha256'],r['target']
        assert sha(r['source'])==r['sha256'],r['source']
    for alias,target in dependency['aliases'].items():assert str(Path(alias).resolve(strict=True))==target
    head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True,timeout=10).strip()
    assert head==p['source_head'],'isolated checkout HEAD changed'
    dirty=subprocess.check_output(['git','-c','core.quotepath=false','status','--porcelain','--untracked-files=all'],cwd=root,text=True,timeout=10)
    owned_outputs={'?? docs/research/indoor-final-integration/'+p['label']+suffix for suffix in ('.json','.claim','.log')}
    unexpected=[line for line in dirty.splitlines()if line not in owned_outputs]
    assert not unexpected,unexpected

def publish(result):
    temporary=out/'receipt.pending.json'
    with temporary.open('w')as f:json.dump(result,f,indent=2);f.write('\n');f.flush();os.fsync(f.fileno())
    os.replace(temporary,out/'receipt.json')

result={'schema':'walkthu-isolated-full-gate-result/v1','status':'pending','plan_sha256':a.sha256,'source_app_base':p['app_base'],'command':p['command'],'command_started':False}
publish(result)
pre_source=False;post_source=False;core=None;core_sha=None;execution_started=None;execution_wall=None;pre_elapsed=None;post_elapsed=None;original_residue=None;cleanup_elapsed=None
try:
    first=sample('admission-after-copy')
    assert first['conservative']+p['own_future_bytes']+p['other_future_bytes']+1024**3<15*1024**3
    assert first['free']['/tmp']>=p['tmp_admission_bytes']
    assert first['free'][p['output_filesystem']]>=p['output_admission_bytes']
    guard();pre_source=True;pre_elapsed=time.monotonic()-START
    assert pre_elapsed<30,'outer preflight30s'
    env=os.environ.copy()
    # Keep injected proxy/CA/auth guards. Do not log their values. No credential,
    # dotenv, Next cache, or home file is copied from the original checkout.
    env.pop('NODE_PATH',None)
    env.update(PATH=str(Path(p['tools']['node']['path']).parent)+':/usr/bin:/bin',
       NODE_OPTIONS=p['node_options'],VITEST_MAX_WORKERS='1',PYTHONDONTWRITEBYTECODE='1',
       TMPDIR=str(out/'temp'),TMP=str(out/'temp'),TEMP=str(out/'temp'),
       NODE_COMPILE_CACHE=str(out/'cache/node'),XDG_CACHE_HOME=str(out/'cache'),
       NPM_CONFIG_CACHE=str(out/'cache/npm'),NEXT_TELEMETRY_DISABLED='1',CI='1')
    for forbidden in ['NEXT_FONT_GOOGLE_MOCKED_RESPONSES']:
        assert not env.get(forbidden),'mocked font response forbidden'
    argv=[p['tools']['python']['path'],'-B',str(root/'scripts/check-application-gate.py'),str(root),'--label',p['label'],'--workers','1','--stage','full']
    with(out/'supervisor.log').open('xb')as stream:
        child=subprocess.Popen(argv,cwd=root,env=env,stdout=stream,stderr=subprocess.STDOUT,start_new_session=True)
        result.update(status='running',command_started=True,argv=argv,child_pid=child.pid);publish(result)
        execution_started=time.monotonic()
        print(json.dumps({'actual_started':True,'pid':child.pid,'plan_sha256':a.sha256,'root':str(root)}),flush=True)
        while child.poll()is None:
            owned();sample('full-verify-supervisor')
            assert time.monotonic()-START<3690,'outer command deadline'
            time.sleep(1)
        code=child.wait();execution_wall=time.monotonic()-execution_started
except BaseException as e:failure=repr(e)
finally:
    cleaning=True;cleanup_start=time.monotonic();original_residue=owned()
    for sig in (signal.SIGTERM,signal.SIGKILL):
        current=owned()
        for g in {v['group']for v in current.values()}:
            try:os.killpg(g,sig)
            except ProcessLookupError:pass
        until=min(cleanup_start+20,time.monotonic()+(15 if sig==signal.SIGTERM else 3))
        while current and time.monotonic()<until:
            if child:child.poll()
            try:
                while os.waitpid(-1,os.WNOHANG)[0]:pass
            except ChildProcessError:pass
            current=owned();time.sleep(.05)
    cleanup_elapsed=time.monotonic()-cleanup_start
    if child and code is None:code=child.poll()
remaining=owned();t=table()
pid_absence={str(i):not(i in t and t[i]['start_ticks']==v['start_ticks'])for i,v in known.items()}
group_absence={str(g):not any(v['group']==g for v in t.values())for g in groups}
post_start=time.monotonic()
try:
    guard();post_source=True
    path=root/'docs/research/indoor-final-integration'/(p['label']+'.json')
    if child is not None:core=json.loads(path.read_bytes());core_sha=sha(path)
    sample('post-source-cleanup');post_elapsed=time.monotonic()-post_start
    assert post_elapsed<30,'outer postcheck30s'
except BaseException as e:failure=failure or 'postcheck: '+repr(e)
passed=code==0 and not failure and pre_source and post_source and not interruptions and not remaining and all(pid_absence.values())and all(group_absence.values())and cleanup_elapsed<20 and core is not None and core.get('passed')is True and core.get('full_verification')is True and core.get('stage')=='full'and time.monotonic()-START<3740
result.update(status='passed'if passed else 'failed',actual_exit=code,failure=failure,interruptions=interruptions,
    source_pre_post_held=pre_source and post_source,preflight_elapsed_s=pre_elapsed,postcheck_elapsed_s=post_elapsed,
    command_observed_wall_s=execution_wall,original_residue_after_command=original_residue,cleanup_elapsed_s=cleanup_elapsed,
    known_pid_epochs=known,known_pid_absence=pid_absence,known_group_absence=group_absence,remaining_owned=remaining,
    core_receipt=core,core_receipt_sha256=core_sha,samples=samples,prepublication_elapsed_s=time.monotonic()-START,
    evidence_limits=['Cloud installed-dependency/application verification only; no hardware/phone-accuracy claim.',
      'Source/dependencies independently copied to existing /dev/shm. No new mount, source hardlink, changed Next config/output path or installed version. Every installed original/copied body is hashed pre/post.',
      'Raw source-clock/frame metadata and physical tracking qualification require separate evidence.',
      'Node MJS controls outside default Vitest include are not automatically rerun by this gate.',
      'Resource/PID observations are sampled best effort, not a cgroup quota or global process proof.',
      'SIGKILL/host loss can leave pending receipt and requires external recovery.'])
publish(result)
sample('after-receipt-publication')
terminal={'status':result['status'],'receipt':str(out/'receipt.json'),'sha256':sha(out/'receipt.json'),'checked_elapsed_s':time.monotonic()-START,'remaining_owned':owned()}
print(json.dumps(terminal),flush=True)
raise SystemExit(0 if passed and time.monotonic()-START<3740 and not terminal['remaining_owned'] else 1)
