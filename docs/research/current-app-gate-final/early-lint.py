"""Actual early changed-source ESLint; 512MiB/CPU1/60s; never edit source."""
import time
START=time.monotonic()
import ctypes,hashlib,json,os,resource,signal,subprocess,uuid
from pathlib import Path
root=Path('/workspace/scratch/indoor-runtime');h=Path(__file__).resolve();out=Path('/tmp/walkthu-current-web-lint-'+str(uuid.uuid4()));out.mkdir(mode=0o700);M=1024**2
node=Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node');eslint=root/'node_modules/eslint/bin/eslint.js';known={};samples=[];child=None;failure=None;code=None;pre=False;post=False
os.sched_setaffinity(0,{1});assert ctypes.CDLL(None).prctl(36,1,0,0,0)==0

def sha(p):
 with Path(p).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
def git(*args):return subprocess.check_output(['git',*args],cwd=root,text=True,timeout=5).strip()
head=git('rev-parse','HEAD');tree=git('rev-parse','HEAD:apps/web');changed=git('diff','--name-only','925a146ba066188fd36c0774db77d75f67ca7be1',head,'--','apps/web').splitlines();files=[x for x in changed if x.endswith(('.ts','.tsx','.mts','.js','.mjs','.cjs'))and(root/x).is_file()]
pins=[{'path':str(p.resolve()),'sha256':sha(p)}for p in [*[root/f for f in files],root/'apps/web/eslint.config.mjs',root/'apps/web/package.json',root/'package.json',eslint,node,h]]
command=[str(node),'--max-old-space-size=384',str(eslint),'--no-cache',*[f.removeprefix('apps/web/')for f in files]]
(out/'plan.json').write_text(json.dumps({'head':head,'webTree':tree,'pins':pins,'argv':command,'bounds':{'ownRssBytes':512*M,'childHeapMiB':384,'wholeSeconds':60,'logBytes':256*1024,'cpu':[1]}},indent=2)+'\n')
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
 assert r['conservative']<15*1024**3 and r['ownRss']<512*M and not any(r['oom'].values())and r['free']['/tmp']>=512*M and r['free']['/workspace']>=128*M
 return r
def guard():
 for pin in pins:assert sha(pin['path'])==pin['sha256'],pin['path']
 assert git('rev-parse','HEAD:apps/web')==tree

def interrupt(sig,_):raise InterruptedError('signal'+str(sig))
signal.signal(signal.SIGTERM,interrupt);signal.signal(signal.SIGINT,interrupt)
try:
 first=sample('admission');assert first['conservative']+512*M+4608*M+1024*M<15*1024**3
 guard();pre=True
 def restrict():resource.setrlimit(resource.RLIMIT_FSIZE,(256*1024,256*1024))
 with(out/'eslint.log').open('xb')as log:
  child=subprocess.Popen(command,cwd=root/'apps/web',stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=restrict,env={**os.environ,'NODE_COMPILE_CACHE':str(out/'node-cache'),'NEXT_TELEMETRY_DISABLED':'1'})
  while child.poll()is None:sample('eslint');assert time.monotonic()-START<50;time.sleep(.1)
  code=child.wait()
except BaseException as e:failure=repr(e)
finally:
 for sig in [signal.SIGTERM,signal.SIGKILL]:
  for g in {x['group']for x in owned().values()}:
   try:os.killpg(g,sig)
   except ProcessLookupError:pass
  until=time.monotonic()+1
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
receipt={'schema':'walkthu-current-web-lint/v1','status':'passed'if code==0 and failure is None and pre and post and not remaining and all(absence.values())and all(groups.values())else'failed','actualExit':code,'failure':failure,'head':head,'webTree':tree,'selectedFiles':len(files),'pins':len(pins),'sourcePrePostHeld':pre and post,'known':known,'absentEpochs':absence,'absentGroups':groups,'remaining':remaining,'samples':samples,'elapsed':time.monotonic()-START,'logSha256':sha(out/'eslint.log')if(out/'eslint.log').exists()else None,'logBytes':(out/'eslint.log').stat().st_size if(out/'eslint.log').exists()else None,'scope':'Actual changed web TS/JS/MJS/CJS ESLint only. Not types/build/full verification. Installed closure not wholly rehashed; exact entry/source/config pinned. Outer wrapper PID/start epoch unknown.'}
(out/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps({'status':receipt['status'],'actualExit':code,'failure':failure,'seconds':time.monotonic()-START,'output':str(out),'receiptSha256':sha(out/'receipt.json')}),flush=True);raise SystemExit(0 if receipt['status']=='passed'else 1)
