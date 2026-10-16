"""MIT. Six authored DTO budget checks only; no compiler/module/data execution."""
from pathlib import Path
import ctypes,hashlib,json,os,signal,subprocess,sys,threading,time,uuid
H=Path(__file__).resolve().parent;BASE=H.parents[1]/'experiments/original-flow-packaged-replay';sys.path[:0]=[str(BASE),str(BASE/'grid32')]
from resources import snapshot,accounted,ANON_LIMIT,no_new_oom,watch_guard
from stage import cleanup,children
started=time.monotonic();deadline=started+60;os.sched_setaffinity(0,{2});out=Path('/tmp/walkthu-native-high-detail-profile-external')/('controls-'+str(uuid.uuid4()));out.mkdir(parents=True);r={'status':'pending','expectedControls':6,'wholeCapSeconds':60,'childCapSeconds':30,'output':str(out),'moduleExecution':False,'compilerExecution':False};child=None;thread=None;stop=threading.Event();save=lambda:(out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
def sha(p):
 h=hashlib.sha256()
 with Path(p).open('rb')as f:
  for b in iter(lambda:f.read(65536),b''):
   if time.monotonic()>=deadline:raise TimeoutError('whole60')
   h.update(b)
 return h.hexdigest()
def verify():
 for p in plan['inputs']:
  f=Path(p['path'])
  if f.stat().st_size!=p['bytes']or sha(f)!=p['sha256']or str(f.resolve())!=p['realpath']:raise ValueError('control-source-identity')
def disk():
 for where,minimum in [('/tmp',536870912),('/workspace',134217728)]:
  v=os.statvfs(where)
  if v.f_bavail*v.f_frsize<minimum:raise ValueError('control-disk-reserve')
 if sum(p.stat().st_size for p in out.rglob('*')if p.is_file())>134217728:raise ValueError('control-output-budget')
try:
 signal.signal(signal.SIGALRM,lambda *_:(_ for _ in ()).throw(TimeoutError('control-whole60')));signal.alarm(50);plan=json.loads((H/'controls-plan.json').read_text());r['planSha256']=sha(H/'controls-plan.json');verify();r['sourcePreGuard']=True
 if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or children():raise ValueError('fresh-control-subreaper')
 baseline=snapshot();no_new_oom(baseline,baseline);r['projectedConservative']=accounted(baseline)+402653184+1342177280+134217728
 if r['projectedConservative']>ANON_LIMIT:raise ValueError('control-memory-forecast15GiB')
 disk()
 def watch():
  try:
   while not stop.wait(.5):watch_guard(baseline,snapshot());disk()
  except BaseException as e:
   r['watchFailure']=str(e)
   if child:
    try:os.killpg(child.pid,signal.SIGKILL)
    except ProcessLookupError:pass
 thread=threading.Thread(target=watch,daemon=True);thread.start();argv=[plan['node']['path'],'--max-old-space-size=256',str(H/'transport-budget.test.mjs')];r['argv']=argv
 with(out/'stdout.txt').open('xb')as log:
  child=subprocess.Popen(argv,cwd=H,stdout=log,stderr=subprocess.STDOUT,start_new_session=True);r['ownedPG']=child.pid;save();r['exitCode']=child.wait(timeout=min(30,deadline-time.monotonic()-10));r['cleanup']=cleanup(child)
 text=(out/'stdout.txt').read_text();passed=all(x in text for x in ['ℹ tests 6\n','ℹ pass 6\n','ℹ fail 0\n'])or all(x in text for x in ['# tests 6\n','# pass 6\n','# fail 0\n'])
 if r['exitCode']!=0 or not passed:raise ValueError('six-control-failure')
 r['all6Passed']=True;r['status']='passed'
except BaseException as e:r.update(status='failed',error=type(e).__name__+':'+str(e))
finally:
 signal.alarm(0);stop.set()
 if thread:thread.join(2)
 try:
  signal.alarm(max(1,int(deadline-time.monotonic())));r['cleanup']=cleanup(child);verify();r['sourcePostGuard']=True;r['noNewOOM']=no_new_oom(baseline,snapshot());disk()
  if children()or r.get('watchFailure')or r['cleanup']!={'remaining_owned':[],'group_absent':True}:raise ValueError('control-final-owned-or-watch')
 except BaseException as e:r.update(status='failed',finalError=str(e))
 signal.alarm(0);r['wholeSeconds']=time.monotonic()-started
 if r['wholeSeconds']>=60:r['status']='failed';r['capExceeded']=True
 save();print(json.dumps({'status':r['status'],'output':str(out),'wholeSeconds':r['wholeSeconds']}))
sys.exit(0 if r['status']=='passed'else 1)
