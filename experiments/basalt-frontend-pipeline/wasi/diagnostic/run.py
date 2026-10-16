"""MIT. Exact-cache link-only repair; original failed build stays failed."""
import argparse,ctypes,hashlib,importlib.util,json,math,os,resource,signal,subprocess,sys,time,uuid,shlex
from pathlib import Path
HERE=Path(__file__).resolve().parent.parent
PLAN=HERE/'diagnostic/plan.json'
BASE=HERE.parent

def main():
 started=time.monotonic();sys.dont_write_bytecode=True
 sys.path.insert(0,str(BASE))
 cli=argparse.ArgumentParser();cli.add_argument('--plan-sha256',required=True);args=cli.parse_args()
 folder=Path('/tmp/walkthu-basalt-frontend-pipeline-external')/('wasi-frontend-diagnostic-'+str(uuid.uuid4()));folder.mkdir(parents=True)
 r={'status':'pending','id':folder.name,'output':str(folder),'whole_cap_s':240,'execution_cap_s':220,'commands':[],'plan_sha256':args.plan_sha256,'native_qualified_positions':0,'continuation_only':True,'prior_failed_process_wall_s':309.55403884500265,'prior_failed_candidate_wall_s':307.61174792799284,'prior_failed_link_process_wall_s':109.1594913029985,'postbuild_source_alias_authority':True}
 save=lambda:(folder/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
 save();plan=None;runner=None;child=None
 def remaining():
  n=240-(time.monotonic()-started)
  if n<=0:raise TimeoutError('inclusive-whole-build')
  return n
 def sha(p):
  d=hashlib.sha256()
  with Path(p).open('rb')as f:
   for block in iter(lambda:f.read(65536),b''):remaining();d.update(block)
  return d.hexdigest()
 def disk():
  n=sum(p.stat().st_size for p in folder.rglob('*')if p.is_file())
  if n>128*1024**2:raise ValueError('aggregate-build-disk-cap')
  if os.statvfs(folder).f_bavail*os.statvfs(folder).f_frsize<512*1024**2:raise ValueError('build-disk-reserve')
  return n
 def verify():
  runner.verify({'sources':plan['sources'],'runtime':plan['runtime']})
  for p,d in plan['known_sha256'].items():
   if sha(p)!=d:raise ValueError('predeclared-original-closure-changed:'+p)
 def command(argv,cap):
  nonlocal child
  seconds=min(cap,220-(time.monotonic()-started)-4)
  if seconds<=0:raise TimeoutError('no-child-budget')
  disk();entry={'argv':argv,'status':'started'};r['commands'].append(entry);save();before=time.monotonic()
  def limits():resource.setrlimit(resource.RLIMIT_FSIZE,(33554432,33554432));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
  with(folder/('job-'+str(len(r['commands']))+'.txt')).open('xb')as log:
   child=subprocess.Popen(argv,cwd=HERE,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1','OMP_NUM_THREADS':'1','OPENBLAS_NUM_THREADS':'1'})
   try:entry['exit_code']=child.wait(timeout=seconds)
   finally:
    entry['remaining_owned']=runner.clean(child)
    try:os.killpg(child.pid,0);entry['group_absent']=False
    except ProcessLookupError:entry['group_absent']=True
    entry['wall_s']=time.monotonic()-before
  child=None;entry['status']='passed'if entry.get('exit_code')==0 and entry['group_absent']and not entry['remaining_owned']else'failed';disk();save()
  if entry['status']!='passed':raise RuntimeError('lifecycle-build-child-failed')
 try:
  def interrupted(*_):raise InterruptedError('caller-interrupted')
  def alarm(*_):raise TimeoutError('inclusive-build-deadline')
  signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGINT,interrupted);signal.signal(signal.SIGALRM,alarm);signal.alarm(max(1,math.ceil(220-(time.monotonic()-started))))
  if any(os.environ.get(k)for k in ['CPATH','CPLUS_INCLUDE_PATH','C_INCLUDE_PATH','LIBRARY_PATH','LD_PRELOAD']):raise ValueError('ambient-build-input')
  if sha(PLAN)!=args.plan_sha256:raise ValueError('plan-sha')
  plan=json.loads((PLAN).read_text())
  spec=importlib.util.spec_from_file_location('original_runner',BASE/'run.py');runner=importlib.util.module_from_spec(spec);spec.loader.exec_module(runner);runner.WHOLE_DEADLINE=started+240
  if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or runner.children():raise ValueError('fresh-subreaper')
  verify();r['pre_guard_passed']=True;save()
  command([sys.executable,plan['original_sdk_verifier']],90)
  for cmd,cap in zip(plan['commands'],[30]):command([v.replace('@OUTPUT@',str(folder))for v in cmd],cap)
  known={**plan['known_sha256'],**{v['path']:v['sha256']for v in plan['sources']}}
  r['actual_compile_dependencies']={};r['SDK_archive_admitted_dependencies']=[]
  sdk=Path(plan['SDK_namespace']).resolve()
  for dep in map(Path,plan['preserved_depfiles']):
   for item in shlex.split(dep.read_text().replace('\\\n',' ').split(':',1)[1]):
    p=str(Path(item).resolve());d=sha(p)
    if known.get(p)!=d and known.get(str(Path(item)))!=d:
     if not Path(p).is_relative_to(sdk):raise ValueError('unfrozen-actual-dependency:'+p)
     r['SDK_archive_admitted_dependencies'].append(p)
    r['actual_compile_dependencies'][p]=d
  module=Path(plan['postbuild_frontend']['path']);digest=sha(module)
  r['artifacts']={'frontend.wasm':{'path':str(module),'realpath':str(module.resolve()),'bytes':module.stat().st_size,'sha256':digest}}
  command([plan['runtime']['node']['path'],'--experimental-strip-types',str(HERE/'diagnostic/check.mjs'),str(module),str(folder),plan['runtime']['calibration']['path'],plan['runtime']['config']['path'],plan['runtime']['authoredReference']['path']],90)
  r['authored_actual_check']=json.loads((folder/'frontend-check-summary.json').read_text())
  if r['authored_actual_check'].get('diagnosticCompleted')is not True or r['authored_actual_check'].get('successfulPackets')!=48 or r['authored_actual_check'].get('clientTerminalRejections')!=2:raise ValueError('complete-diagnostic-required')
  command([sys.executable,plan['original_sdk_verifier']],90)
  r['status']='completed-wasi-frontend-diagnostic'
 except BaseException as error:r.update(status='failed',error_type=type(error).__name__,reason=str(error)[:300])
 finally:
  signal.alarm(0)
  try:
   if runner:r['remaining_owned']=runner.clean(child)
   if plan is None or runner is None:raise ValueError('no-verified-plan')
   signal.alarm(max(1,math.ceil(remaining())));verify();r['post_guard_passed']=True
   if r['remaining_owned']:raise ValueError('remaining-owned')
   for pin in r.get('artifacts',{}).values():
    if sha(pin['path'])!=pin['sha256']:raise ValueError('new-artifact-changed')
   r['disk_bytes']=disk()
  except BaseException as error:r.update(status='failed',final_error=type(error).__name__,final_reason=str(error)[:300])
  signal.alarm(0);r['elapsed_s']=time.monotonic()-started
  if r['elapsed_s']>240:r['status']='failed';r['whole_cap_exceeded']=True
  save()
 print(json.dumps({'status':r['status'],'elapsed_s':r['elapsed_s'],'output':str(folder)}));return 0 if r['status']=='completed-wasi-frontend-diagnostic'else 1
if __name__=='__main__':raise SystemExit(main())
