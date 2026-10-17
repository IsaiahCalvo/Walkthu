"""Finite current-source types/lint with write-free commands and retained failures."""
import time
START=time.monotonic()
import argparse,ctypes,hashlib,json,os,signal,subprocess
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--plan',type=Path,required=True);p.add_argument('--sha256',required=True);a=p.parse_args();raw=a.plan.read_bytes();assert hashlib.sha256(raw).hexdigest()==a.sha256;plan=json.loads(raw);assert plan['schema']=='walkthu-current-types-lint/v1'and plan['release'];root=Path(plan['root']);out=Path(plan['output']);assert not out.exists();out.mkdir(mode=0o700)
os.sched_setaffinity(0,{1,2,3,4});assert ctypes.CDLL(None).prctl(36,1,0,0,0)==0
M=1024**2;known={};samples=[];stages=[];child=None;failure=None;pre=False;post=False

def digest(path):
 with Path(path).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
def table():
 t={}
 for d in Path('/proc').glob('[0-9]*'):
  try:
   f=(d/'stat').read_text().rsplit(') ',1)[1].split();t[int(d.name)]={'start':f[19],'parent':int(f[1]),'group':int(f[2]),'rss':int(f[21])*os.sysconf('SC_PAGE_SIZE')}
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
 s=dict(x.split()for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());e=dict(x.split()for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines());r={'elapsed':time.monotonic()-START,'stage':stage,'conservative':sum(int(s[k])for k in ['anon','shmem','kernel']),'oom':{k:int(e[k])for k in ['oom','oom_kill','oom_group_kill']},'ownRss':sum(x['rss']for x in owned().values())+table()[os.getpid()]['rss'],'free':{d:os.statvfs(d).f_bavail*os.statvfs(d).f_frsize for d in ['/tmp','/workspace']}};samples.append(r)
 assert len(samples)<1500 and not any(r['oom'].values())and r['conservative']<15*1024**3 and r['ownRss']<plan['bounds']['ownBytes']and r['free']['/tmp']>=512*M and r['free']['/workspace']>=128*M
 return r
def guard():
 assert a.plan.read_bytes()==raw
 for pin in plan['pins']:assert digest(pin['path'])==pin['sha256'],pin['path']
 for alias,target in plan['aliases'].items():assert str(Path(alias).resolve(strict=True))==target
 for item,tree in plan['sourceTrees'].items():assert subprocess.check_output(['git','rev-parse','HEAD:'+item],cwd=root,text=True,timeout=10).strip()==tree,item

def interrupt(sig,_):raise InterruptedError('signal'+str(sig))
signal.signal(signal.SIGTERM,interrupt);signal.signal(signal.SIGINT,interrupt)
try:
 first=sample('admission');assert first['conservative']+plan['bounds']['ownBytes']+plan['bounds']['otherBytes']+1024**3<15*1024**3
 guard();pre=True;assert time.monotonic()-START<25
 env={**os.environ,'PATH':str(Path(plan['node']).parent)+os.pathsep+os.environ['PATH'],'NODE_OPTIONS':'--max-old-space-size=2048','NODE_COMPILE_CACHE':str(out/'node-cache'),'NEXT_TELEMETRY_DISABLED':'1','PYTHONDONTWRITEBYTECODE':'1','NPM_CONFIG_CACHE':str(out/'npm-cache'),'XDG_CACHE_HOME':str(out/'cache'),'TMPDIR':str(out),'TMP':str(out),'TEMP':str(out)}
 executionStart=time.monotonic()
 for command in plan['commands']:
  before=time.monotonic()
  with(out/(command['stage']+'.log')).open('xb')as log:
   child=subprocess.Popen(command['argv'],cwd=command['cwd'],env=env,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
   while child.poll()is None:sample(command['stage']);assert time.monotonic()-executionStart<300;time.sleep(.25)
   code=child.wait()
  stages.append({'stage':command['stage'],'argv':command['argv'],'exit':code,'seconds':time.monotonic()-before});print(json.dumps(stages[-1]),flush=True)
  assert code==0,'actual stage failure '+command['stage']
except BaseException as e:failure=repr(e)
finally:
 cleanup=time.monotonic()
 for sig in [signal.SIGTERM,signal.SIGKILL]:
  for group in {v['group']for v in owned().values()}:
   try:os.killpg(group,sig)
   except ProcessLookupError:pass
  until=min(cleanup+10,time.monotonic()+(5 if sig==signal.SIGTERM else 2))
  while owned()and time.monotonic()<until:
   if child:child.poll()
   try:
    while os.waitpid(-1,os.WNOHANG)[0]:pass
   except ChildProcessError:pass
   time.sleep(.05)
 remaining=owned()
try:guard();post=True;sample('post')
except BaseException as e:failure=failure or'finalguard:'+repr(e)
t=table();absence={str(i):not(i in t and t[i]['start']==v['start'])for i,v in known.items()};groups={str(g):not any(v['group']==g for v in t.values())for g in {v['group']for v in known.values()}}
passed=failure is None and pre and post and len(stages)==4 and all(x['exit']==0 for x in stages)and not remaining and all(absence.values())and all(groups.values())and time.monotonic()-START<355
receipt={'schema':'walkthu-current-types-lint-result/v1','status':'passed'if passed else'failed','planSha256':a.sha256,'sourceHead':plan['sourceHead'],'stages':stages,'failure':failure,'sourcePrePostHeld':pre and post,'known':known,'absentEpochs':absence,'absentGroups':groups,'remaining':remaining,'samples':samples,'elapsedBeforePublication':time.monotonic()-START,'limits':[plan['scope'],'Installed dependencies reused read-only; this selected check does not rehash every installed dependency body.','Resource sampling is best effort; outer tool PID/start epoch not independently captured.']}
(out/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps({'status':receipt['status'],'receipt':str(out/'receipt.json'),'sha256':digest(out/'receipt.json'),'seconds':time.monotonic()-START}),flush=True);raise SystemExit(0 if passed else 1)
