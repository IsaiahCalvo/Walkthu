"""Original MIT. Bounded independent current-byte review, no estimator or raw-row parsing."""
import ctypes,hashlib,json,os,signal,subprocess,sys,time,uuid
from pathlib import Path
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[1];START=time.monotonic();OUT=Path('/tmp/walkthu-continuity-compiled-review')/uuid.uuid4().hex;OUT.mkdir(parents=True)
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
plan_path=HERE/'plan.json';expected=sys.argv[1];plan=json.loads(plan_path.read_text());groups=[];children=[]
r={'protocol':'walkthu-continuity-compiled-review-execution/v1','status':'pending','planSha256':expected,'cpu':4,'pythonAddressSpaceMiB':512,'wholeCapSeconds':180,'workCapSeconds':160,'cleanupCapSeconds':10,'postCapSeconds':10,'stages':[],'memory':[],'noPublicRows':True,'noGT':True,'noEstimator':True,'contention':'Shared host; assigned public/browser/compiler lanes may run. No latency qualification.'}
def save():
 p=OUT/'receipt.tmp';p.write_text(json.dumps(r,indent=2)+'\n');p.replace(OUT/'receipt.json')
def pins():
 if sha(plan_path)!=expected:raise RuntimeError('plan-changed')
 for pin in [*plan['sources'],*plan['metadata'],plan['handoff']]:
  p=Path(pin['path'])
  if p.is_symlink()or not p.is_file()or p.stat().st_size!=pin['bytes']or sha(p)!=pin['sha256']:raise RuntimeError('source-tool-pin-changed')
def memory():
 c=Path('/sys/fs/cgroup');s=dict((k,int(v))for k,v in map(str.split,(c/'memory.stat').read_text().splitlines()));events=dict((k,int(v))for k,v in map(str.split,(c/'memory.events').read_text().splitlines()))
 return {'conservativeBytes':sum(s.get(k,0)for k in ['anon','shmem','kernel','file_dirty','file_writeback']),'oom':events.get('oom',0),'oomKill':events.get('oom_kill',0),'tmpFreeBytes':os.statvfs('/tmp').f_bavail*os.statvfs('/tmp').f_frsize}
def scan():
 rows=[]
 for p in Path('/proc').iterdir():
  if not p.name.isdecimal():continue
  try:s=(p/'stat').read_text().rsplit(') ',1)[1].split();pid=int(p.name);ppid=int(s[1]);pg=int(s[2])
  except(OSError,ValueError,IndexError):continue
  if pg in groups or ppid==os.getpid():rows.append({'pid':pid,'ppid':ppid,'pgid':pg,'state':s[0]})
 return rows
def watch():
 m=memory();r['memory'].append(m)
 if m['conservativeBytes']>=15*1024**3 or m['oom']or m['oomKill']or m['tmpFreeBytes']<512*1024**2:raise RuntimeError('sampled-memory-oom-disk-stop')
 if time.monotonic()-START>160:raise TimeoutError('work-cap160')
def command(name,args,cap):
 pins();watch();log=OUT/(name+'.txt');s={'name':name,'argv':['taskset','-c','4',*args]};r['stages'].append(s);save();at=time.monotonic();p=None
 try:
  with log.open('xb')as f:p=subprocess.Popen(s['argv'],cwd=ROOT,stdout=f,stderr=subprocess.STDOUT,start_new_session=True,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'},preexec_fn=lambda:__import__('resource').setrlimit(__import__('resource').RLIMIT_AS,(512*1024**2,512*1024**2)))
  groups.append(p.pid);children.append(p);s['pid']=p.pid;save()
  while p.poll()is None:
   watch()
   if time.monotonic()-at>cap:raise TimeoutError('stage-cap:'+name)
   time.sleep(.5)
  if p.returncode:raise RuntimeError('stage-failed:'+name)
 finally:s.update(wallSeconds=time.monotonic()-at,exitCode=p.poll()if p else None,logSha256=sha(log)if log.exists()else None);save()
def interrupted(sig,frame):raise InterruptedError('controlled-interruption')
for sig in [signal.SIGTERM,signal.SIGINT]:signal.signal(sig,interrupted)
save();print(json.dumps({'out':str(OUT),'pid':os.getpid(),'cpu':4}),flush=True)
try:
 if ctypes.CDLL(None,use_errno=True).prctl(36,1,0,0,0):raise RuntimeError('subreaper-required')
 pins();r['memory']=[memory()]
 if r['memory'][0]['conservativeBytes']+512*1024**2>=15*1024**3:raise RuntimeError('fresh-headroom-failed')
 watch();command('authored-controls',[plan['python'],'-B','-m','unittest','discover','-s','experiments/continuity-compiled-review','-p','test_review.py','-v'],30);command('compiled-closure',[plan['python'],'-B',str(HERE/'review.py'),str(plan_path),expected,str(OUT/'independent-review.json')],120);pins();r['status']='completed'
except BaseException as error:r.update(status='failed',error={'type':type(error).__name__,'reason':str(error)[:300]})
finally:
 r['workSeconds']=time.monotonic()-START
 for sig in [signal.SIGTERM,signal.SIGINT]:signal.signal(sig,signal.SIG_IGN)
 at=time.monotonic();r['originalResidue']=scan()
 for pg in groups:
  try:os.killpg(pg,signal.SIGTERM)
  except ProcessLookupError:pass
 while time.monotonic()-at<8:
  try:
   while os.waitpid(-1,os.WNOHANG)[0]:pass
  except ChildProcessError:pass
  rows=scan()
  if not rows:break
  for row in rows:
   try:os.kill(row['pid'],signal.SIGKILL)
   except ProcessLookupError:pass
  time.sleep(.03)
 r['finalOwned']=scan();r['cleanupSeconds']=time.monotonic()-at;post=time.monotonic()
 try:pins();r['sourceUnchanged']=True
 except Exception as error:r.update(sourceUnchanged=False,postError=str(error))
 r['memory'].append(memory());r['outputs']={p.name:{'bytes':p.stat().st_size,'sha256':sha(p)}for p in OUT.iterdir()if p.is_file()and p.name not in ['receipt.json','receipt.tmp']};r['postSeconds']=time.monotonic()-post;r['wholeSeconds']=time.monotonic()-START
 if r['finalOwned']or not r.get('sourceUnchanged')or r['workSeconds']>160 or r['cleanupSeconds']>10 or r['postSeconds']>10 or r['wholeSeconds']>180:r['status']='failed'
 save();print(json.dumps({'receipt':str(OUT/'receipt.json'),'status':r['status'],'wholeSeconds':r['wholeSeconds'],'finalOwned':r['finalOwned']}))
raise SystemExit(0 if r['status']=='completed'else 1)
