"""MIT. One thin generic wrapper TU; exact completed numerical object reuse."""
from pathlib import Path
import argparse,ctypes,json,math,os,resource,shlex,signal,subprocess,sys,time
HERE=Path(__file__).resolve().parent
sys.path.append(str(HERE.parent/'basalt-solver-health/continuity'))
sys.path.append(str(HERE.parent/'basalt-solver-health'))
from resource_watch import ResourceWatch
from run_trace import cleanup,children
from plan_build import sha,known_dependency_set

def parse_dep(path):
 text=path.read_text().replace('\\\n',' ')
 if ':'not in text:raise ValueError('dependency-file-shape')
 return shlex.split(text.split(':',1)[1])

def main():
 start=time.monotonic();parser=argparse.ArgumentParser();parser.add_argument('--plan',type=Path,required=True);parser.add_argument('--sha256',required=True);parser.add_argument('--output',type=Path,required=True);a=parser.parse_args()
 folder=a.output.resolve();base=Path('/tmp/walkthu-basalt-generic-context-external')
 if folder.parent!=base or folder.exists()or any(p.is_symlink()for p in[base,*base.parents]):raise ValueError('fresh-external-output')
 folder.mkdir();r={'status':'pending','passed':False,'whole_cap_s':600,'execution_cap_s':540,'stages':{},'runtime_qualified':False,'registry_admitted':False,'new_estimator_compile':False,'new_bridge_compile':False,'GT_read':False};save=lambda:(folder/'receipt.json').write_text(json.dumps(r,indent=2)+'\n');save();plan=None;child=None;watch=None
 def verify():
  if sha(a.plan)!=a.sha256:raise ValueError('caller-plan-drift')
  actual={}
  for name,digest in plan['known_sha256'].items():
   if not Path(name).is_file()or sha(Path(name))!=digest:raise ValueError('exact-compiled-input-drift')
   actual[name]=digest
  for name,canonical in{**plan['alias_realpaths'],**plan['tool_realpaths']}.items():
   if str(Path(name).resolve())!=canonical:raise ValueError('namespace-alias-drift')
  current=sorted(str(p)for p in Path(plan['generic_root']).rglob('*')if p.is_file())
  if current!=plan['generic_root_file_set']:raise ValueError('all-generic-file-set-drift')
  for root,expected in plan['whole_shim_root_sets'].items():
   if sorted(str(p)for p in Path(root).rglob('*')if p.is_file())!=expected:raise ValueError('whole-shim-root-set-drift')
  return actual
 def interrupted(*_):raise InterruptedError('caller-interrupted')
 def deadline(*_):raise TimeoutError('execution540')
 try:
  signal.signal(signal.SIGINT,interrupted);signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGALRM,deadline);signal.alarm(540)
  if any(os.environ.get(k)for k in ['CPATH','CPLUS_INCLUDE_PATH','C_INCLUDE_PATH','LIBRARY_PATH','LD_PRELOAD']):raise ValueError('ambient-compiler-input')
  if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or children():raise ValueError('fresh-subreaper')
  if sha(a.plan)!=a.sha256:raise ValueError('caller-plan')
  plan=json.loads(a.plan.read_text());r['plan_sha256']=a.sha256;r['actual_affinity']=sorted(os.sched_getaffinity(0));r['stages']={stage['stage']:{'status':'not-executed'}for stage in plan['stages']}
  if str(folder)!=plan['build_output']:raise ValueError('planned-output-binding')
  if plan['compiler_AS_limit_bytes']!=2*1024**3:raise ValueError('planned-AS2-limit-required')
  watch=ResourceWatch(folder);watch.sample('preflight-before-input-verification');r['source_before']=verify();r['reuse_objects']=plan['reuse_objects'];r['dependency_evidence']={}
  # Existing complete object/MD/current-input identities and actual prior
  # compiler commands are in caller-pinned plan and checked BEFORE any compiler.
  for item in plan['reuse_objects']:
   for key in ['object','depfile']:
    p=item[key]
    if Path(p['path']).stat().st_size!=p['bytes']or sha(Path(p['path']))!=p['sha256']:raise ValueError('completed-reuse-byte-identity')
   known_dependency_set(item['compiled_input_sha256'],plan['known_sha256'])
  (folder/'baseline').mkdir();(folder/'generic').mkdir();save()
  preflight=None
  for stage in plan['stages']:
   name=stage['stage'];row=r['stages'][name];command=[v.replace('@BUILD@',str(folder))for v in stage['command']]
   if name=='generic-reactor'and preflight is None:raise ValueError('compile-requires-complete-known-preflight')
   row.update(status='pending',command=command);save();before=time.monotonic();remaining=540-(before-start)
   if remaining<=4:raise TimeoutError('no-stage-budget')
   watch.sample(name+'-before-launch')
   with(folder/(name+'.txt')).open('x')as log:
    def limits():
     resource.setrlimit(resource.RLIMIT_CORE,(0,0));resource.setrlimit(resource.RLIMIT_FSIZE,(64*1024**2,64*1024**2));resource.setrlimit(resource.RLIMIT_AS,(2*1024**3,2*1024**3))
    child=subprocess.Popen(command,cwd=HERE,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={**os.environ,'OMP_NUM_THREADS':'1','OPENBLAS_NUM_THREADS':'1','PYTHONDONTWRITEBYTECODE':'1'});row['pid']=child.pid;save()
    try:
     end=before+min(stage['cap_s'],remaining-4)
     while True:
      watch.sample(name)
      if sum(p.stat().st_size for p in folder.rglob('*')if p.is_file())>128*1024**2:raise ValueError('output-cap')
      left=end-time.monotonic()
      if left<=0:row['timed_out']=True;break
      try:row['exit_code']=child.wait(timeout=min(.5,left));break
      except subprocess.TimeoutExpired:pass
    finally:
     row['remaining_owned']=cleanup(child)
     try:os.killpg(child.pid,0);row['group_absent']=False
     except ProcessLookupError:row['group_absent']=True
     row['wall_s']=time.monotonic()-before;row['status']='passed'if row.get('exit_code')==0 and not row.get('timed_out')and row['remaining_owned']==[]and row['group_absent']else'failed';child=None;save()
   if row['status']!='passed':raise ValueError('stage-failed')
   if name=='baseline-exact-link':
    if sha(folder/'baseline/reactor.wasm')!=plan['expected_baseline_sha256']:raise ValueError('old-baseline-byte-difference')
    r['baseline_byte_exact']=True
   if name=='generic-reactor-preflight':
    preflight=known_dependency_set(parse_dep(folder/'generic-reactor-preflight.d'),plan['known_sha256']);r['dependency_evidence']['preflight']=preflight
    for required in [str(Path(plan['prepared_root'])/'generic_context.h'),str(Path(plan['prepared_root'])/'residual_integration.h')]:
     if required not in preflight:raise ValueError('new-generic-header-not-used')
   if name=='generic-reactor':
    compiled=known_dependency_set(parse_dep(folder/'generic-reactor.d'),plan['known_sha256'])
    if compiled!=preflight:raise ValueError('actual-MD-versus-preflight-drift')
    r['dependency_evidence']['actual-compile']=compiled
   save()
  module=folder/'generic/reactor.wasm';r['artifact']={'path':str(module),'bytes':module.stat().st_size,'sha256':sha(module)};r['host']=plan['host'];r.update(status='completed-generic-context-artifact-build',passed=True)
 except BaseException as error:r.update(status='failed',passed=False,error_type=type(error).__name__,failure_reason=str(error)if len(str(error))<100 else'external-details-only')
 finally:
  signal.alarm(0);r['remaining_owned']=cleanup(child)
  try:
   if plan is None or time.monotonic()-start>=600:raise TimeoutError('postguard-cap')
   signal.alarm(max(1,math.ceil(600-(time.monotonic()-start))));r['source_after']=verify();r['source_unchanged']=r.get('source_before')==r['source_after']
  except BaseException as error:r.update(status='failed',passed=False,postguard_error=type(error).__name__)
  finally:signal.alarm(0)
  if watch is not None:r['resource_guard']=watch.summary
  r['elapsed_s']=time.monotonic()-start;r['total_output_bytes']=sum(p.stat().st_size for p in folder.rglob('*')if p.is_file())
  if r['elapsed_s']>=600 or r['remaining_owned']or not r.get('source_unchanged')or r['total_output_bytes']>128*1024**2:r.update(status='failed',passed=False)
  save();r['post_publication_checkpoint_s']=time.monotonic()-start;save()
 print(json.dumps({'status':r['status'],'passed':r['passed'],'elapsed_s':r['elapsed_s'],'output':str(folder)}));return 0 if r['passed']else 1
if __name__=='__main__':main()
