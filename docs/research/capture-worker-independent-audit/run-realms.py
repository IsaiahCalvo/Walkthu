"""Finite public-journal timing owner; no source or original artifact writes."""
import time
START=time.monotonic()
import argparse,ctypes,hashlib,json,os,signal,subprocess
from pathlib import Path
q=argparse.ArgumentParser();q.add_argument('--plan',required=True);q.add_argument('--sha256',required=True);a=q.parse_args()
raw=Path(a.plan).read_bytes();assert hashlib.sha256(raw).hexdigest()==a.sha256
p=json.loads(raw);assert p['schema']=='walkthu-generated-worker-real305-heartbeat-plan/v1'and p['release']is True
out=Path(p['output']);assert not out.exists();out.mkdir(mode=0o700)
os.sched_setaffinity(0,{1});assert ctypes.CDLL(None).prctl(36,1,0,0,0)==0
M=1024**2;known={};samples=[];child=None;failure=None;code=None;pre=False;post=False;control_code=None
def sha(path):
 with Path(path).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
def guard():
 assert Path(a.plan).read_bytes()==raw
 for pin in p['pins']:assert sha(pin['path'])==pin['sha256'],pin['path']
def table():
 t={}
 for d in Path('/proc').glob('[0-9]*'):
  try:
   f=(d/'stat').read_text().rsplit(') ',1)[1].split();t[int(d.name)]={'start':f[19],'parent':int(f[1]),'group':int(f[2]),'state':f[0],'rss':int(f[21])*os.sysconf('SC_PAGE_SIZE')}
  except FileNotFoundError:pass
 return t
def owned():
 t=table();ids={i for i,v in t.items()if v['parent']==os.getpid()or i in known and v['start']==known[i]['start']}
 while True:
  more={i for i,v in t.items()if v['parent']in ids}
  if more<=ids:break
  ids|=more
 for i in ids:known[i]=t[i]
 return{i:t[i]for i in ids}
def sample(stage):
 s=dict(x.split()for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());e=dict(x.split()for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
 r={'elapsed_s':time.monotonic()-START,'stage':stage,'conservative':sum(int(s[k])for k in ('anon','shmem','kernel')),'oom':{k:int(e[k])for k in ('oom','oom_kill','oom_group_kill')},'free':{d:os.statvfs(d).f_bavail*os.statvfs(d).f_frsize for d in ['/tmp','/workspace']},'own_RSS':sum(x['rss']for x in owned().values())+table()[os.getpid()]['rss']};samples.append(r)
 assert len(samples)<760 and not any(r['oom'].values())and r['conservative']<15*1024**3 and r['own_RSS']<1024*M and r['free']['/tmp']>=512*M and r['free']['/workspace']>=128*M
 return r
def interrupt(sig,_):raise InterruptedError('signal'+str(sig))
signal.signal(signal.SIGTERM,interrupt);signal.signal(signal.SIGINT,interrupt)
try:
 first=sample('admission');assert first['conservative']+1024*M+3*1024**3+1024**3<15*1024**3
 guard();pre=True
 # The independent regression uses the repository-relative file copied into
 # the frozen implementation checkout, so it checks the same actual source.
 control=[p['node'],'--max-old-space-size=192','--test',p['staleControl']]
 with(out/'independent-stale.stdout').open('xb')as cstdout,(out/'independent-stale.stderr').open('xb')as cstderr:
  child=subprocess.Popen(control,stdout=cstdout,stderr=cstderr,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1','NODE_COMPILE_CACHE':str(out/'node-cache')},start_new_session=True)
  control_start=time.monotonic()
  while child.poll()is None:sample('independent-stale');assert time.monotonic()-control_start<25;time.sleep(.25)
  control_code=child.wait();assert control_code==0,'independent stale-receipt control failed'
 argv=[p['node'],'--max-old-space-size=256',p['worker'],a.plan,a.sha256,str(out/'timing.json')]
 env=os.environ.copy();env.update(PYTHONDONTWRITEBYTECODE='1',TMPDIR=str(out),TMP=str(out),TEMP=str(out),NODE_COMPILE_CACHE=str(out/'node-cache'))
 with(out/'stdout').open('xb')as stdout,(out/'stderr').open('xb')as stderr:
  child=subprocess.Popen(argv,stdout=stdout,stderr=stderr,env=env,start_new_session=True)
  print(json.dumps({'actual_started':True,'pid':child.pid,'plan_sha256':a.sha256}),flush=True)
  while child.poll()is None:sample('timing');assert time.monotonic()-START<155;time.sleep(.25)
  code=child.wait()
except BaseException as e:failure=repr(e)
finally:
 cleanup_start=time.monotonic()
 for sig in(signal.SIGTERM,signal.SIGKILL):
  for item in owned().values():
   try:os.killpg(item['group'],sig)
   except ProcessLookupError:pass
  until=min(cleanup_start+10,time.monotonic()+(5 if sig==signal.SIGTERM else 2))
  while owned()and time.monotonic()<until:
   if child:child.poll()
   try:
    while os.waitpid(-1,os.WNOHANG)[0]:pass
   except ChildProcessError:pass
   time.sleep(.05)
 if child and code is None:code=child.poll()
 remaining=owned()
try:guard();post=True;sample('post-source-cleanup')
except BaseException as e:failure=failure or'finalguard:'+repr(e)
t=table();absence={str(i):not(i in t and t[i]['start']==v['start'])for i,v in known.items()};groups={str(g):not any(v['group']==g for v in t.values())for g in {v['group']for v in known.values()}}
passed=code==0 and failure is None and pre and post and not remaining and all(absence.values())and all(groups.values())and time.monotonic()-START<175
r={'schema':'walkthu-real-program305-heartbeat-owner/v1','status':'passed'if passed else'failed','plan_sha256':a.sha256,'actual_exit':code,'independent_control_exit':control_code,'failure':failure,'source_pre_post_held':pre and post,'known':known,'old_epoch_absence':absence,'groups_absent':groups,'remaining':remaining,'samples':samples,'elapsed_s_before_publication':time.monotonic()-START,'timing_sha256':sha(out/'timing.json')if(out/'timing.json').exists()else None}
(out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n');print(json.dumps({'status':r['status'],'elapsed_s':time.monotonic()-START,'receipt':str(out/'receipt.json'),'sha256':sha(out/'receipt.json')}),flush=True)
raise SystemExit(0 if passed else 1)
