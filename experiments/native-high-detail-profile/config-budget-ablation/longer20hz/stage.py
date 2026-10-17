#!/usr/bin/env python3
"""MIT. One fresh owned launch per stage, inclusive guards/publication/cleanup."""
from pathlib import Path
import argparse,ctypes,hashlib,json,math,os,resource,signal,subprocess,sys,time,threading,uuid
H=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
BASE=H.parents[2]/'original-flow-packaged-replay'
sys.path[:0]=[str(BASE)]
from stage import cleanup,children
from resources import snapshot,accounted,no_new_oom,watch_guard,ANON_LIMIT

def main():
 started=time.monotonic()
 cli=argparse.ArgumentParser();cli.add_argument('action',choices=['controls','prepare','runtime','post']);cli.add_argument('--plan-sha256',required=True);cli.add_argument('--cpu',type=int,required=True);cli.add_argument('--additional-reserve-bytes',type=int,required=True);cli.add_argument('--runtime-admission');cli.add_argument('--runtime-admission-sha256');cli.add_argument('--post-admission');cli.add_argument('--post-admission-sha256');a=cli.parse_args()
 cap={'controls':120,'prepare':60,'runtime':900,'post':180}[a.action];deadline=started+cap
 os.sched_setaffinity(0,{a.cpu})
 out=Path('/tmp/walkthu-native-high-detail-profile-external')/('longer20Hz-'+a.action+'-'+str(uuid.uuid4()));out.mkdir(parents=True)
 r={'schema':'high-detail-longer20Hz-stage/v1','uuid':out.name,'status':'pending','action':a.action,'output':str(out),'cpu':a.cpu,'wholeCapSeconds':cap,'childStatus':'not-launched','runtimeModuleExecution':a.action=='runtime','nativeQualified':False,'uiResponsiveness':'not-assessed-node-only','numericalParity':'failed','remainingOwned':None}
 plan=None;child=None;childBegan=None;memory=None;manifest=None;admission=None;stop=threading.Event();thread=None;watch={'samples':0,'peakAccountedBytes':0,'failure':None}
 def save():(out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
 def remaining(reserve=0):
  v=deadline-time.monotonic()-reserve
  if v<=0:raise TimeoutError('inclusive-whole-stage-cap')
  return v
 def sha(p):
  h=hashlib.sha256()
  with Path(p).open('rb')as f:
   for b in iter(lambda:f.read(65536),b''):remaining();h.update(b)
  return h.hexdigest()
 def check(p):
  f=Path(p['path'])
  if not f.is_file()or f.stat().st_size!=p['bytes']or p.get('realpath',str(f.resolve()))!=str(f.resolve())or sha(f)!=p['sha256']:raise ValueError('exact-frozen-input:'+str(f))
 def verify():
  if sha(H/'plan.json')!=a.plan_sha256 or str(H.parents[3])!=plan['executionTree']:raise ValueError('exact-plan-or-execution-tree')
  for p in plan['allInputs']:check(p)
  if admission:
   check({'path':a.runtime_admission or a.post_admission,'bytes':admission['_bytes'],'sha256':a.runtime_admission_sha256 or a.post_admission_sha256})
   for p in admission.get('pins',[]):check(p)
   for k in (['controlsReceipt','prepareReceipt']if a.action=='runtime'else['runtimeReceipt','runtimeSeal','postBundle']):check(admission[k])
  if manifest:
   if sha(plan['assetsManifest']['path'])!=plan['assetsManifest']['sha256']:raise ValueError('exact-materialized-manifest')
   for name,p in manifest['files'].items():
    if Path(name).name!=name:raise ValueError('manifest-path')
    check({'path':str(Path(plan['assetsManifest']['path']).parent/name),**p})
 def disk():
  for where,minimum in [('/tmp',536870912),('/workspace',134217728)]:
   v=os.statvfs(where)
   if v.f_bavail*v.f_frsize<minimum:raise ValueError('filesystem-reserve:'+where)
  size=sum(p.stat().st_size for p in out.rglob('*')if p.is_file())
  if size>268435456:raise ValueError('sampled-output256MiB')
  return {'outputBytes':size,'tmpFreeBytes':os.statvfs('/tmp').f_bavail*os.statvfs('/tmp').f_frsize,'scope':'sampled pre/during/post, no hard aggregate quota'}
 save()
 try:
  def interrupted(*_):raise InterruptedError('owned-stage-interrupted')
  def alarm(*_):raise TimeoutError('inclusive-stage-deadline')
  signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGINT,interrupted);signal.signal(signal.SIGALRM,alarm);signal.alarm(max(1,math.ceil(remaining(10))))
  if sha(H/'plan.json')!=a.plan_sha256:raise ValueError('explicit-plan-sha')
  plan=json.loads((H/'plan.json').read_text());r['planSha256']=a.plan_sha256;r['expectedControls']=plan['expectedControls'] if a.action=='controls'else None
  if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or children():raise ValueError('fresh-subreaper-required')
  if a.action in ['runtime','post']:
   f=a.runtime_admission if a.action=='runtime'else a.post_admission;want=a.runtime_admission_sha256 if a.action=='runtime'else a.post_admission_sha256
   if not f or not want or sha(f)!=want:raise ValueError('fresh-explicit-admission-sha-required')
   admission=json.loads(Path(f).read_text());admission['_bytes']=Path(f).stat().st_size
   if admission['sourcePlanSha256']!=a.plan_sha256 or admission['requiresFreshRootRuntimeRelease']is not True:raise ValueError('new-prospective-stage-admission')
   r['admissionSha256']=want;r['runtimeAdmissionPath']=f if a.action=='runtime'else None
   if a.action=='runtime':
    for key in ['controlsReceipt','prepareReceipt']:
     check(admission[key]);prior=json.loads(Path(admission[key]['path']).read_text())
     if prior['status']!='passed'or prior['planSha256']!=a.plan_sha256 or prior['remainingOwned']!=[]:raise ValueError('source-controls-and-prepare-must-pass')
    manifest=json.loads(Path(plan['assetsManifest']['path']).read_text())
   else:
    check(admission['runtimeReceipt']);prior=json.loads(Path(admission['runtimeReceipt']['path']).read_text())
    if prior['status']!='passed'or prior['planSha256']!=a.plan_sha256 or prior['remainingOwned']!=[]:raise ValueError('post-needs-terminal-passed-runtime')
  verify();r['sourcePreGuard']=True;r['initialDisk']=disk();
  if a.action=='runtime'and r['initialDisk']['tmpFreeBytes']<805306368:raise ValueError('fresh-projected256MiB-plus512MiB-reserve')
  memory=snapshot();r['initialCgroup']=memory;no_new_oom(memory,memory)
  forecast=accounted(memory)+(2415919104 if a.action=='runtime'else 536870912)+a.additional_reserve_bytes
  r['resourceForecast']={'sharedConservativeBytes':accounted(memory),'additionalReserveBytes':a.additional_reserve_bytes,'ownEngineeringEstimateBytes':2415919104 if a.action=='runtime'else 536870912,'forecastBytes':forecast,'limitBytes':ANON_LIMIT,'notHardQuotaOrReservation':True}
  if a.additional_reserve_bytes<0 or forecast>ANON_LIMIT:raise ValueError('shared15GiB-fresh-admission')
  command=[plan['tools']['node']['path'],'--max-old-space-size=256']
  if a.action=='controls':command+=['--test','--test-reporter=tap','--test-concurrency=1',str(H/'source.test.mjs')]
  elif a.action=='prepare':(out/'prepared').mkdir();command +=[str(H/'prepare.cjs'),str(H/'plan.json'),a.plan_sha256,str(out/'prepared')]
  elif a.action=='runtime':(out/'runtime').mkdir();command +=[str(H/'run.mjs'),str(Path(plan['assetsManifest']['path']).parent),str(out/'runtime'),str(H/'plan.json')]
  else:command +=[admission['postBundle']['path'],str(H/'plan.json'),a.plan_sha256,admission['runtimeSeal']['path'],str(out/'aggregate.json')]
  r['argv']=command;r['childStatus']='launch-attempted';save();childBegan=time.monotonic()
  def limits():resource.setrlimit(resource.RLIMIT_FSIZE,(134217728,134217728));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
  with(out/'stdout.txt').open('xb')as log:
   child=subprocess.Popen(command,cwd=H,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={**os.environ,'NODE_OPTIONS':'--max-old-space-size=256','PYTHONDONTWRITEBYTECODE':'1','OMP_NUM_THREADS':'1','OPENBLAS_NUM_THREADS':'1'})
   r['ownedPG']=child.pid;r['childStatus']='spawned';save()
   def watchfn():
    cpu=time.thread_time()
    try:
     while not stop.wait(.5):
      current=snapshot();watch_guard(memory,current);disk();watch['samples']+=1;watch['peakAccountedBytes']=max(watch['peakAccountedBytes'],accounted(current))
    except BaseException as e:
     watch['failure']=type(e).__name__+':'+str(e)
     try:os.killpg(child.pid,signal.SIGKILL)
     except ProcessLookupError:pass
    finally:watch['threadCpuSeconds']=time.thread_time()-cpu
   thread=threading.Thread(target=watchfn,daemon=True);thread.start();childDeadline=min(deadline-10,childBegan+({'controls':90,'prepare':40,'runtime':870,'post':150}[a.action]))
   while True:
    pid,status,usage=os.wait4(child.pid,os.WNOHANG)
    if pid:
     child.returncode=os.waitstatus_to_exitcode(status);r['exitCode']=child.returncode;r['childStatus']='exited';r['childRusage']={'maxRssLinuxKiB':usage.ru_maxrss,'userSeconds':usage.ru_utime,'systemSeconds':usage.ru_stime,'scope':'direct owned child wait4; not simultaneous process-tree RSS sum'};break
    if time.monotonic()>=childDeadline:raise TimeoutError('owned-child-deadline')
    time.sleep(.025)
  r['childWallSeconds']=time.monotonic()-childBegan;r['afterChildDisk']=disk()
  if r['exitCode']!=0:raise ValueError('child-exit-nonzero')
  if a.action=='controls':
   text=(out/'stdout.txt').read_text();r['allControlsPassed']=all(s in text for s in ['# tests 12\n','# pass 12\n','# fail 0\n','Ran 6 tests'])
   if not r['allControlsPassed']:raise ValueError('all12-Node-groups-and6-Python-tests')
  if a.action=='runtime':
   r['summary']=json.loads((out/'runtime/summary.json').read_text())
   if r['summary']['status']!='passed':raise ValueError('whole-public-runtime-failed')
  if a.action=='runtime':
   def pinfile(p):return {'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)}
   seal={'schema':'high-detail-longer20Hz-output-seal/v1','planSha256':a.plan_sha256,'summary':pinfile(out/'runtime/summary.json'),'cases':{c['name']:{'expected':c['expectedFrames'],'completed':c['completed'],'acknowledged':c['acknowledged'],'rows':pinfile(out/'runtime'/c['name']/'raw.jsonl'),'trace':pinfile(out/'runtime'/c['name']/'trace.jsonl')}for c in r['summary']['cases']}}
   (out/'runtime-seal.json').write_text(json.dumps(seal,indent=2)+'\n')
  if a.action=='post'and json.loads((out/'aggregate.json').read_text())['status']!='completed-software-only-prospective-readiness':raise ValueError('post-denominator-status')
  r['status']='passed'
 except BaseException as e:r.update(status='failed',reason=type(e).__name__+':'+str(e)[:512])
 finally:
  signal.alarm(0);stop.set()
  if childBegan is not None:r['attemptWallObservedSeconds']=time.monotonic()-childBegan
  if thread:thread.join(2)
  try:
   signal.signal(signal.SIGALRM,lambda *_:(_ for _ in ()).throw(TimeoutError('final-guards-cap')));signal.alarm(max(1,math.ceil(remaining())))
   r['cleanup']=cleanup(child);r['remainingOwned']=r['cleanup']['remaining_owned'];r['resourceWatch']=watch
   if r['remainingOwned']or child is not None and r['cleanup']['group_absent']is not True or thread and thread.is_alive()or watch['failure']:raise ValueError('strict-owned-or-watch-failure')
   if not plan:raise ValueError('no-verified-plan')
   verify();r['sourcePostGuard']=True
   if memory:r['finalCgroup']=snapshot();r['noNewOOM']=no_new_oom(memory,r['finalCgroup'])
   if a.action=='prepare'and(out/'prepared/post-source-seal.json').is_file():r['preparedPost']=json.loads((out/'prepared/post-source-seal.json').read_text())
   r['finalDisk']=disk();r['retainedFiles']=[{'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)}for p in sorted(out.rglob('*'))if p.is_file()and p.name!='receipt.json']
  except BaseException as e:r.update(status='failed',finalReason=type(e).__name__+':'+str(e)[:512])
  signal.alarm(0);r['wholeSeconds']=time.monotonic()-started
  if r['wholeSeconds']>=cap:r.update(status='failed',capExceeded=True)
  save()
  try:r['postWriteDisk']=disk()
  except BaseException as e:r.update(status='failed',publicationDiskFailure=type(e).__name__+':'+str(e)[:256]);save()
  r['postWriteObservationSeconds']=time.monotonic()-started
  if r['postWriteObservationSeconds']>=cap:r.update(status='failed',capExceeded=True)
  save()
  terminalObserved=time.monotonic()-started
  if terminalObserved>=cap:r.update(status='failed',capExceeded=True);save()
 print(json.dumps({'status':r['status'],'output':str(out),'wholeSeconds':r['wholeSeconds'],'postWriteObservationSeconds':r['postWriteObservationSeconds'],'remainingOwned':r['remainingOwned'],'terminalObservedSeconds':terminalObserved,'durationScope':'monotonic lower bound observed after last normal receipt write; outer caller duration also required'}));return 0 if r['status']=='passed'else 1
if __name__=='__main__':raise SystemExit(main())
