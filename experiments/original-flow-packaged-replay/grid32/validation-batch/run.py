"""MIT. One serial six-control batch; no SDK/target/dataset or real wait4 child."""
from pathlib import Path
import argparse,ctypes,hashlib,json,math,os,resource,signal,subprocess,sys,threading,time,uuid
HERE=Path(__file__).resolve().parent
GRID=HERE.parent
PARENT=GRID.parent
sys.path.insert(0,str(PARENT))
from resources import snapshot,accounted,ANON_LIMIT,no_new_oom,watch_guard
from stage import children,cleanup

def main():
 started=time.monotonic();os.sched_setaffinity(0,{3});sys.dont_write_bytecode=True
 a=argparse.ArgumentParser();a.add_argument('--plan-sha256',required=True);a=a.parse_args();deadline=started+90
 out=Path('/tmp/walkthu-original-flow-packaged-replay-external')/('grid32-six-controls-'+str(uuid.uuid4()));out.mkdir(parents=True)
 r={'status':'pending','expected':6,'capSeconds':90,'output':str(out),'planSha256':a.plan_sha256,'nodeHeapMiB':256,'executionCpu':3,'jobs':[{'name':n,'expected':3,'status':'not-executed'}for n in ['configuration','RSS-mock']],'noSDKBuildDatasetOrTarget':True};save=lambda:(out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n');save()
 plan=None;child=None;stop=threading.Event();watch=None;memory={'samples':0,'peakAccounted':0,'failure':None,'cpuSeconds':0}
 def left():
  n=deadline-time.monotonic()
  if n<=0:raise TimeoutError('inclusive90-control-stage')
  return n
 def sha(p):
  h=hashlib.sha256()
  with Path(p).open('rb')as f:
   for b in iter(lambda:f.read(65536),b''):left();h.update(b)
  return h.hexdigest()
 def verify():
  for pin in plan['inputs']:
   p=Path(pin['path'])
   if p.stat().st_size!=pin['bytes']or sha(p)!=pin['sha256']or str(p.resolve())!=pin['realpath']:raise ValueError('exact-frozen-input')
 def disk():
  sizes=[p.stat().st_size for p in out.rglob('*')if p.is_file()];t=os.statvfs('/tmp');w=os.statvfs('/workspace');v={'outputBytes':sum(sizes),'tmpFreeBytes':t.f_bavail*t.f_frsize,'overlayFreeBytes':w.f_bavail*w.f_frsize}
  if sum(sizes)>134217728 or any(n>33554432 for n in sizes)or v['tmpFreeBytes']<536870912 or v['overlayFreeBytes']<134217728:raise ValueError('output-or-filesystem-reserve')
  return v
 try:
  signal.signal(signal.SIGALRM,lambda *_:(_ for _ in ()).throw(TimeoutError('operation78-reserves12of90')));signal.signal(signal.SIGTERM,lambda *_:(_ for _ in ()).throw(InterruptedError('caller-term')));signal.signal(signal.SIGINT,lambda *_:(_ for _ in ()).throw(InterruptedError('caller-int')));signal.alarm(78)
  if sha(HERE/'plan.json')!=a.plan_sha256:raise ValueError('exact-batch-plan')
  plan=json.loads((HERE/'plan.json').read_text());r['initialDisk']=disk()
  if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or children():raise ValueError('fresh-subreaper')
  baseline=snapshot();r['initialCgroup']=baseline;no_new_oom(baseline,baseline)
  if accounted(baseline)+320*1024**2>ANON_LIMIT:raise ValueError('serial-child256-plus-helper64-estimate')
  r['memoryScope']='one serial Node heap256MiB or Python mock child plus64MiB helper estimate; no aggregate quota/reservation guarantee'
  def monitor():
   before=time.thread_time()
   try:
    while not stop.wait(.5):
     v=snapshot();memory['samples']+=1;memory['peakAccounted']=max(memory['peakAccounted'],accounted(v));watch_guard(baseline,v)
   except BaseException as e:
    memory['failure']=type(e).__name__+':'+str(e)[:160]
    if child:
     try:os.killpg(child.pid,signal.SIGTERM)
     except ProcessLookupError:pass
     if not stop.wait(.25):
      try:os.killpg(child.pid,signal.SIGKILL)
      except ProcessLookupError:pass
   finally:memory['cpuSeconds']=time.thread_time()-before
  watch=threading.Thread(target=monitor,daemon=True);watch.start();verify();r['preGuard']=True;save()
  commands=[[plan['node']['path'],'--max-old-space-size=256',str(GRID/'configuration.test.mjs')],[plan['python']['path'],'-B',str(GRID/'child_usage.test.py')]]
  for entry,argv in zip(r['jobs'],commands):
   if memory['failure']:raise ValueError('resource-watch-failed')
   seconds=min(30,left()-12)
   if seconds<=0:raise TimeoutError('no-positive-child-budget')
   entry.update(status='launch-attempted',argv=argv);disk();save();before=time.monotonic()
   def limits():resource.setrlimit(resource.RLIMIT_FSIZE,(33554432,33554432));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
   try:
    with(out/(entry['name']+'.txt')).open('xb')as log:child=subprocess.Popen(argv,cwd=GRID,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1','NODE_OPTIONS':''});entry['exitCode']=child.wait(timeout=seconds)
    text=(out/(entry['name']+'.txt')).read_text()
    if entry['name']=='configuration':entry['reportFormat']='tap'if all(v in text for v in ['# tests 3\n','# pass 3\n','# fail 0\n'])else'node-spec'if all(v in text for v in ['ℹ tests 3\n','ℹ pass 3\n','ℹ fail 0\n'])else'unknown';entry['all3Passed']=entry['reportFormat']!='unknown'
    else:entry['all3Passed']='Ran 3 tests in 'in text and '\nOK\n'in text
    entry['status']='passed'if entry['exitCode']==0 and entry['all3Passed']else'failed'
   finally:
    entry['wallSeconds']=time.monotonic()-before;entry['cleanup']=cleanup(child);child=None;disk();save()
   if entry['status']!='passed'or entry['cleanup']!={'remaining_owned':[],'group_absent':True}:raise ValueError('child-failure-or-strict-cleanup')
  r['status']='passed'
 except BaseException as e:
  r.update(status='failed',error=type(e).__name__+':'+str(e)[:220])
  for e in r['jobs']:
   if e['status']=='launch-attempted':e['status']='launch-or-exit-unknown'
 finally:
  signal.alarm(0);stop.set()
  try:
   if watch:watch.join(timeout=2)
   r['cleanup']=cleanup(child);r['memoryWatch']=memory
   if r['cleanup']['remaining_owned']or child and r['cleanup']['group_absent']is not True or watch and(watch.is_alive()or memory['failure']):raise ValueError('strict-cleanup-or-watch')
   signal.signal(signal.SIGALRM,lambda *_:(_ for _ in ()).throw(TimeoutError('final90-deadline')));signal.alarm(max(1,math.ceil(left())))
   if plan is None:raise ValueError('no-plan')
   verify();r['postGuard']=True;r['finalCgroup']=snapshot();r['noNewOOM']=no_new_oom(baseline,r['finalCgroup']);r['finalDisk']=disk();r['logs']=[{'name':p.name,'bytes':p.stat().st_size,'sha256':sha(p)}for p in out.glob('*.txt')]
  except BaseException as e:r.update(status='failed',finalError=type(e).__name__+':'+str(e)[:220])
  signal.alarm(0);r['wholeSeconds']=time.monotonic()-started
  if r['wholeSeconds']>=90:r.update(status='failed',capExceeded=True)
  save();terminal=time.monotonic()-started
  if terminal>=90:r.update(status='failed',capExceeded=True);save()
 print(json.dumps({'status':r['status'],'output':str(out),'postWriteObservedSeconds':terminal}));return 0 if r['status']=='passed'else 1
if __name__=='__main__':raise SystemExit(main())
