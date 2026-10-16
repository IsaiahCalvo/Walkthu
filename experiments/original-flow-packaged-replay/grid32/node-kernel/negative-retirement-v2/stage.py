"""MIT. Node kernel only; fresh resource admission required, no Chromium/UI result."""
from pathlib import Path
import argparse,ctypes,hashlib,json,math,os,resource,signal,subprocess,sys,threading,time,uuid
HERE=Path(__file__).resolve().parent;KERNEL=HERE.parent;GRID=KERNEL.parent;BASE=GRID.parent
sys.path.insert(0,str(BASE));sys.path.insert(0,str(GRID))
from resources import snapshot,accounted,ANON_LIMIT,no_new_oom,watch_guard
from stage import cleanup,children
from child_usage import wait_until,finish_for_usage

def main():
 started=time.monotonic();os.sched_setaffinity(0,{2});sys.dont_write_bytecode=True
 cli=argparse.ArgumentParser();cli.add_argument('action',choices=['controls','runtime']);cli.add_argument('--plan-sha256',required=True);cli.add_argument('--guest-pid',type=int,required=True);cli.add_argument('--guest-start-ticks',required=True);cli.add_argument('--guest-terminal',action='store_true');cli.add_argument('--dense-terminal',action='store_true',required=True);a=cli.parse_args();cap=60 if a.action=='controls'else 120;deadline=started+cap
 out=Path('/tmp/walkthu-original-flow-packaged-replay-external')/('grid32-node-negative-v2-'+str(uuid.uuid4()));out.mkdir(parents=True)
 r={'status':'pending','expected':8 if a.action=='controls'else 3,'action':a.action,'planSha256':a.plan_sha256,'wholeSecondsCap':cap,'childSecondsCap':30 if a.action=='controls'else 90,'role':'Node-kernel-negatives-only-v2-no-UI-or-WebView','browser305':'UNEXECUTED','moduleExecution':'not-started','output':str(out)};save=lambda:(out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n');save()
 child=None;plan=None;baseline=None;stop=threading.Event();thread=None;watch={'samples':0,'peakAccounted':0,'failure':None,'cpuSeconds':0}
 def left():
  n=deadline-time.monotonic()
  if n<=0:raise TimeoutError('Node-whole600')
  return n
 def sha(p):
  h=hashlib.sha256()
  with Path(p).open('rb')as f:
   for b in iter(lambda:f.read(65536),b''):left();h.update(b)
  return h.hexdigest()
 def verify():
  for p in plan['inputs']:
   f=Path(p['path'])
   if f.stat().st_size!=p['bytes']or sha(f)!=p['sha256']or str(f.resolve())!=p['realpath']:raise ValueError('node-frozen-source-artifact-input')
 def disk():
  sizes=[p.stat().st_size for p in out.rglob('*')if p.is_file()];s=os.statvfs(out);free=s.f_bavail*s.f_frsize
  if sum(sizes)>134217728 or any(x>33554432 for x in sizes)or free<536870912:raise ValueError('node-output-tmp-reserve')
  return{'bytes':sum(sizes),'free':free}
 try:
  signal.signal(signal.SIGALRM,lambda *_:(_ for _ in ()).throw(TimeoutError('Node-operation575')));signal.signal(signal.SIGTERM,lambda *_:(_ for _ in ()).throw(InterruptedError('caller-term')));signal.signal(signal.SIGINT,lambda *_:(_ for _ in ()).throw(InterruptedError('caller-int')));signal.alarm(45 if a.action=='controls'else 95)
  if sha(HERE/'plan.json')!=a.plan_sha256:raise ValueError('node-plan-sha')
  plan=json.loads((HERE/'plan.json').read_text());verify();r['sourcePreGuard']=True
  if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or children():raise ValueError('fresh-subreaper')
  if a.guest_terminal:
   if a.guest_pid!=0 or a.guest_start_ticks!='terminal' or Path('/proc/344932').exists():raise ValueError('parent-declared-guest-terminal-but-owned-PID-not-absent')
   rss=0;growth=0
  else:
   if a.guest_pid<=0:raise ValueError('explicit-owned-live-guest-required-for-growth-admission')
   guest=Path('/proc')/str(a.guest_pid);fields=(guest/'stat').read_text().rsplit(')',1)[1].split()
   if fields[19]!=a.guest_start_ticks or fields[0]=='Z':raise ValueError('current-owned-guest-start-identity')
   rss=int(next(line.split()[1]for line in(guest/'status').read_text().splitlines()if line.startswith('VmRSS:')))*1024;growth=max(0,3758096384-rss)
  baseline=snapshot();no_new_oom(baseline,baseline);estimate=402653184 if a.action=='controls'else plan['engineeringPhysicalEstimateBytes'];projection=accounted(baseline)+growth+estimate+134217728
  r['admission']={'snapshot':baseline,'guestObservedRSSBytes':None if a.guest_terminal else rss,'guestTerminalParentDeclaredAndPIDAbsent':a.guest_terminal,'guestRemainingEngineeringGrowthBytes':growth,'NodeEngineeringEstimateBytes':estimate,'rootMetadataAllowanceBytes':134217728,'DenseTerminalRequired':a.dense_terminal,'projectedConservative':projection,'limit':ANON_LIMIT,'notQuotaOrReservation':True}
  if projection>ANON_LIMIT:raise ValueError('Node-plus-guest-growth-budget')
  r['initialDisk']=disk();save()
  def monitor():
   t=time.thread_time()
   try:
    while not stop.wait(.5):
     s=snapshot();watch['samples']+=1;watch['peakAccounted']=max(watch['peakAccounted'],accounted(s));watch_guard(baseline,s);disk()
   except BaseException as e:
    watch['failure']=type(e).__name__+':'+str(e)[:160]
    if child:
     try:os.killpg(child.pid,signal.SIGTERM)
     except ProcessLookupError:pass
     if not stop.wait(.25):
      try:os.killpg(child.pid,signal.SIGKILL)
      except ProcessLookupError:pass
   finally:watch['cpuSeconds']=time.thread_time()-t
  thread=threading.Thread(target=monitor,daemon=True);thread.start();argv=[plan['runtime']['node']['path'],'--max-old-space-size=256',str(HERE/'run.mjs'),plan['assetsDir'],str(out/'kernel'),str(HERE/'plan.json')];argv=[plan['runtime']['node']['path'],'--max-old-space-size=256',str(HERE/'retirement.test.mjs')]if a.action=='controls'else argv;r['argv']=argv;r['moduleExecution']='not-executed-pure-controls'if a.action=='controls'else'launch-attempted';save();before=time.monotonic()
  def limits():resource.setrlimit(resource.RLIMIT_FSIZE,(33554432,33554432));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
  with(out/'stdout.txt').open('xb')as log:child=subprocess.Popen(argv,cwd=HERE,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'});r['ownedPG']=child.pid;save();print(json.dumps({'output':str(out),'ownedPG':child.pid,'admission':r['admission']}),flush=True);r['wait4']=wait_until(child,before+min(30 if a.action=='controls'else 90,left()-10 if a.action=='controls'else left()-25));r['exitCode']=child.returncode
  r['childWallSeconds']=time.monotonic()-before;r['cleanup']=cleanup(child)
  if a.action=='runtime':r['kernel']=json.loads((out/'kernel/summary.json').read_text());passed=r['kernel']['status']=='passed'
  else:
   text=(out/'stdout.txt').read_text();passed=all(v in text for v in ['ℹ tests 8\n','ℹ pass 8\n','ℹ fail 0\n'])or all(v in text for v in ['# tests 8\n','# pass 8\n','# fail 0\n']);r['all8ControlsPassed']=passed
  if child.returncode!=0 or not passed or r['cleanup']!={'remaining_owned':[],'group_absent':True}:raise ValueError('Node-kernel-or-owned-cleanup-failed')
  r['status']='controls-passed'if a.action=='controls'else'Node-kernel-three-negatives-passed-UI-unmeasured'
 except BaseException as e:r.update(status='failed',error=type(e).__name__+':'+str(e)[:250])
 finally:
  signal.alarm(0);stop.set()
  try:
   if thread:thread.join(timeout=2)
   r['wait4']=finish_for_usage(child);r['cleanup']=cleanup(child);r['watch']=watch
   if r['cleanup']['remaining_owned']or child and r['cleanup']['group_absent']is not True or thread and(thread.is_alive()or watch['failure']):raise ValueError('Node-final-cleanup-or-watch')
   signal.signal(signal.SIGALRM,lambda *_:(_ for _ in ()).throw(TimeoutError('Node-final600')));signal.alarm(max(1,math.ceil(left())))
   if plan is None or baseline is None:raise ValueError('Node-admission-not-complete')
   verify();r['sourcePostGuard']=True;r['finalCgroup']=snapshot();r['noNewOOM']=no_new_oom(baseline,r['finalCgroup']);r['finalDisk']=disk();r['retainedFiles']=[{'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)}for p in out.rglob('*')if p.is_file()and p.name!='receipt.json']
  except BaseException as e:r.update(status='failed',finalError=type(e).__name__+':'+str(e)[:250])
  signal.alarm(0);r['wholeSeconds']=time.monotonic()-started
  if r['wholeSeconds']>=cap:r.update(status='failed',capExceeded=True)
  save();terminal=time.monotonic()-started
  if terminal>=cap:r.update(status='failed',capExceeded=True);save()
 print(json.dumps({'status':r['status'],'output':str(out),'postWriteObservedSeconds':terminal}));return 0 if r['status']in ['controls-passed','Node-kernel-three-negatives-passed-UI-unmeasured']else 1
if __name__=='__main__':raise SystemExit(main())
