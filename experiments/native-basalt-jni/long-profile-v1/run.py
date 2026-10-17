"""MIT. Bounded fixed601 source-paced GNU320 stages. No execution without an exact external admission."""
import argparse,hashlib,json,math,os,resource,shlex,signal,subprocess,sys,time,types
from pathlib import Path
START=time.monotonic();H=Path(__file__).resolve().parent;BASE=Path('/workspace/scratch/native-basalt-jni-external')
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--plan',type=Path,required=True);p.add_argument('--plan-sha256',required=True);p.add_argument('--admission',type=Path,required=True);p.add_argument('--admission-sha256',required=True);p.add_argument('--output',type=Path,required=True);p.add_argument('--dependency-receipt',type=Path);p.add_argument('--dependency-sha256');p.add_argument('--prepared-case',type=Path);p.add_argument('--case-sha256');p.add_argument('--host-elf',type=Path);p.add_argument('--host-sha256');a=p.parse_args()
 out=a.output.absolute()
 if out.parent!=BASE or out.exists()or any(q.is_symlink()for q in [BASE,*BASE.parents]):raise ValueError('fresh-owned-external-output-required')
 out.mkdir(parents=True,mode=0o700);r={'schema':'walkthu-native-basalt-bounded-stage/v1','status':'pending','phases':[],'memory':[],'Android_executed':False,'native_qualified':False};plan=None;full=None;reaper=None;child=None;groups=[];baseline=None;last_sample=None;closure={};work_open=True;charged=0.0
 def save():
  r['elapsed_s_lower_bound']=time.monotonic()-START;r['prior_charged_wall_s']=charged;r['cumulative_elapsed_s_lower_bound']=charged+r['elapsed_s_lower_bound'];(out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
 def sample(force=False):
  nonlocal last_sample
  now=time.monotonic()
  if not force and last_sample is not None and now-last_sample<.5:return
  cg=Path('/sys/fs/cgroup');s=dict((k,int(v))for k,v in map(str.split,(cg/'memory.stat').read_text().splitlines()));e=dict((k,int(v))for k,v in map(str.split,(cg/'memory.events').read_text().splitlines()))
  m={'at_s':now-START,'conservative_bytes':sum(s.get(k,0)for k in ['anon','shmem','kernel','file_dirty','file_writeback']),'current_bytes':int((cg/'memory.current').read_text()),'oom':e.get('oom',0),'oom_kill':e.get('oom_kill',0),'sample_gap_s':None if last_sample is None else now-last_sample};r['memory'].append(m);last_sample=now
  if m['conservative_bytes']>=15*1024**3 or baseline and any(m[k]>baseline[k]for k in ['oom','oom_kill']):raise RuntimeError('shared-memory-or-OOM-guard')
  return m
 def bound(work=True):
  if charged+time.monotonic()-START>=((plan['work_cap_s']if work else plan['whole_cap_s'])if plan else 180):raise TimeoutError('inclusive-stage-deadline')
  sample()
 def sha(path):
  d=hashlib.sha256()
  with Path(path).open('rb')as f:
   for b in iter(lambda:f.read(1024**2),b''):bound(work_open);d.update(b)
  return d.hexdigest()
 def read_json(path,expected):
  b=Path(path).read_bytes()
  if hashlib.sha256(b).hexdigest()!=expected:raise ValueError('exact-reviewed-JSON-identity')
  return json.loads(b)
 def pin(path):
  p=Path(path);return {'bytes':p.stat().st_size,'sha256':sha(p),'realpath':str(p.resolve())}
 def verify_pin(name,v):
  if pin(name)!=v:raise ValueError('pinned-source-tool-input-drift:'+name)
 def guard():
  if sha(a.plan)!=a.plan_sha256 or sha(plan['parent_plan']['path'])!=plan['parent_plan']['sha256']:raise ValueError('immutable-plan-drift')
  for mapping in [full['source'],full['candidate_source_tool_platform_closure'],plan.get('extra_inputs',{})]:
   for name,v in mapping.items():verify_pin(name,v)
  if 'preparation_inputs'in plan:
   inputs=read_json(plan['preparation_inputs']['path'],plan['preparation_inputs']['sha256'])
   for name,v in inputs['extra_inputs'].items():verify_pin(name,v)
  if a.prepared_case and a.case_sha256:
   fixture=read_json(a.prepared_case,a.case_sha256)
   if not a.host_elf or sha(a.host_elf)!=a.host_sha256:raise ValueError('runtime-artifact-drift')
   for v in [*fixture['model'].values(),fixture['derivation']['evidence'],*[f['gray']for f in fixture['frames']]]:
    if Path(v['path']).is_symlink()or Path(v['path']).stat().st_size!=v['bytes']or sha(v['path'])!=v['sha256']:raise ValueError('prepared-runtime-input-drift')
 def disk():
  total=0
  for q in out.rglob('*'):
   if q.is_symlink():raise RuntimeError('unexpected-owned-output-symlink')
   if q.is_file():total+=q.stat().st_size
  if total>plan['output_cap_bytes']:raise RuntimeError('bounded-output-total')
  for path,reserve in [(out,plan['overlay_reserve_bytes']),(Path('/tmp'),plan['tmp_reserve_bytes'])]:
   st=os.statvfs(path)
   if st.f_bavail*st.f_frsize<reserve:raise RuntimeError('filesystem-reserve')
  return total
 def group(pg):
  try:os.killpg(pg,0);return {'pgid':pg,'absent':False}
  except ProcessLookupError:return {'pgid':pg,'absent':True}
  except BaseException as e:return {'pgid':pg,'absent':None,'error':type(e).__name__}
 def terminate():
  nonlocal child
  for pg in groups:
   for sig in [signal.SIGTERM,signal.SIGKILL]:
    try:os.killpg(pg,sig)
    except ProcessLookupError:pass
  if child:
   try:r['last_child_exit']=child.wait(timeout=3)
   except BaseException as e:r['last_child_wait_unknown']=type(e).__name__;r['status']='failed'
   child=None
 def command(name,argv,cwd=None):
  nonlocal child
  bound();disk();row={'name':name,'status':'started','argv':argv,'cwd':str(cwd or H)};r['phases'].append(row);save();at=time.monotonic()
  def limits():
   resource.setrlimit(resource.RLIMIT_CORE,(0,0));resource.setrlimit(resource.RLIMIT_FSIZE,(plan['file_cap_bytes'],plan['file_cap_bytes']));resource.setrlimit(resource.RLIMIT_AS,(plan['child_virtual_limit_bytes'],plan['child_virtual_limit_bytes']))
  env={k:os.environ[k]for k in ['HOME','USER','LOGNAME']if k in os.environ};env.update(PATH='/usr/bin:/bin',LANG='C.UTF-8',LC_ALL='C.UTF-8',PYTHONDONTWRITEBYTECODE='1',OMP_NUM_THREADS='1',OPENBLAS_NUM_THREADS='1',MKL_NUM_THREADS='1',CMAKE_BUILD_PARALLEL_LEVEL='1',TMPDIR=str(out/'tmp'))
  log=out/(name+'.log')
  try:
   with log.open('xb')as stream, (out/(name+'.stderr.log')).open('xb')as errors:
    child=subprocess.Popen(argv,cwd=cwd or H,stdout=stream,stderr=errors,start_new_session=True,preexec_fn=limits,env=env);groups.append(child.pid);row['pid']=child.pid;save()
    while child.poll()is None:bound();disk();time.sleep(.5)
    row['exit_code']=child.returncode
  except BaseException as e:row.update(status='failed',error=type(e).__name__);raise
  finally:
   if child:
    for sig in [signal.SIGTERM,signal.SIGKILL]:
     try:os.killpg(child.pid,sig)
     except ProcessLookupError:pass
    try:row['exit_code']=child.wait(timeout=3)
    except BaseException as e:row['wait_unknown']=type(e).__name__;row['status']='failed'
    row['group']=group(child.pid);child=None
   try:row['cleanup']=reaper.cleanup_adopted()
   except BaseException as e:row['cleanup']={'remaining_owned_children':None,'error':type(e).__name__};row['status']='failed'
   row['wall_s']=time.monotonic()-at
   if log.exists():row['log_sha256']=sha(log)
   err=out/(name+'.stderr.log')
   if err.exists():row['stderr_sha256']=sha(err)
   save()
  if row.get('exit_code')!=0 or row.get('group',{}).get('absent')is not True or row['cleanup']['remaining_owned_children']is None or row['cleanup']['remaining_owned_children']:raise RuntimeError('actual-command-or-cleanup-failed:'+name)
  row['status']='passed';save();return log
 def dep_paths(path,cwd):
  body=path.read_text().replace('\\\n',' ')
  if ':'not in body:raise ValueError('preprocessor-depfile-shape')
  return {str((Path(v)if Path(v).is_absolute()else Path(cwd)/v).resolve())for v in shlex.split(body.split(':',1)[1])}
 def signature(argv):
  inc=[];defines={};other=[]
  for v in argv[1:]:
   if v.startswith('-I'):inc.append(str(Path(v[2:]).resolve()))
   elif v.startswith('-D'):
    key,_,value=v[2:].partition('=')
    if key in defines and defines[key]!=value:raise ValueError('conflicting-compiler-definition')
    defines[key]=value
   elif v.startswith(('-std=','-O','-fexceptions','-frtti','-fPIC','-pthread')):other.append(v)
  return {'compiler':str(Path(argv[0]).resolve()),'include_order':inc,'defines':defines,'semantic_flags':sorted(set(other))}
 save()
 try:
  def interrupted(*_):raise InterruptedError('owned-stop')
  signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGINT,interrupted)
  plan=read_json(a.plan,a.plan_sha256);full=read_json(plan['parent_plan']['path'],plan['parent_plan']['sha256']);admission=read_json(a.admission,a.admission_sha256)
  if admission.get('schema')!='walkthu-native-basalt-execution-admission/v1'or admission.get('released')is not True or admission.get('stage_plan_sha256')!=a.plan_sha256:raise ValueError('explicit-exact-root-admission-required')
  if str(Path(sys.executable).resolve())!=full['python']or plan['whole_cap_s']>1800:raise ValueError('interpreter-and-finite-stage-cap')
  charged=plan.get('prior_charged_wall_s',0.0)
  if type(charged)not in [int,float]or not math.isfinite(charged)or charged<0:raise ValueError('finite-preserved-prior-charge')
  r.update(stage=plan['stage'],plan_sha256=a.plan_sha256,parent_plan_sha256=plan['parent_plan']['sha256'],whole_cap_s=plan['whole_cap_s'],admission_sha256=a.admission_sha256,original_genuine_GNU_build_prerequisite_charged_s=381.860,original_first8_prerequisite_charged_s=14.930)
  os.sched_setaffinity(0,{0});r['affinity']=sorted(os.sched_getaffinity(0));baseline=sample(True)
  extra=admission.get('other_future_growth_bytes')
  if type(extra)is not int or extra<0 or baseline['conservative_bytes']+plan['forecast_additional_bytes']+extra>=15*1024**3:raise RuntimeError('fresh-combined-forecast-does-not-fit')
  guard();disk();r['source_pre_guard']=True;(out/'tmp').mkdir()
  rv=plan['reaper'];b=Path(rv['path']).read_bytes()
  if hashlib.sha256(b).hexdigest()!=rv['sha256']:raise ValueError('pre-import-reaper-pin')
  reaper=types.ModuleType('owned_native_core_reaper');exec(compile(b,rv['path'],'exec'),reaper.__dict__);r['ownership']=reaper.enable_subreaper()
  if reaper.children():raise RuntimeError('fresh-supervisor-has-children')
  replace=lambda argv:[v.replace('@OUT@',str(out)).replace('@STAGE_PLAN_SHA@',a.plan_sha256)for v in argv]
  if plan['stage']=='prepare-public-case':
   command('prepare',replace(plan['command']))
   target=out/'case/case.json';r.update(status='passed-public-case-preparation-only',case_path=str(target),case=pin(target),estimator_executed=False)
  elif plan['stage']=='thin-GNU-replay-build':
   prior=read_json(plan['prior_build']['path'],plan['prior_build']['sha256']);dependency=read_json(plan['prior_dependency']['path'],plan['prior_dependency']['sha256'])
   if prior['status']!='passed-GNU-core-build-and-ELF-only'or prior['source_post_guard']is not True or prior['parent_plan_sha256']!=plan['parent_plan']['sha256']:raise ValueError('actual-completed-GNU-build-required')
   for name,v in dependency['measured_header_closure'].items():verify_pin(name,v)
   old_commands=json.loads(Path(plan['old_compile_commands']).read_bytes())
   if len(old_commands)!=22:raise ValueError('actual-original22-commands')
   for ent in old_commands:
    source=str(Path(ent['file']).resolve());record=prior['actual_compiler_depfiles'][source];verify_pin(record['depfile'],record['depfile_identity'])
    if dep_paths(Path(record['depfile']),ent['directory'])!=set(dependency['preprocessor_TU_headers'][source]):raise ValueError('original-object-header-closure')
    if signature(ent.get('arguments')or shlex.split(ent['command']))!=dependency['compile_signatures'][source]:raise ValueError('original-object-compiler-signature')
   for name,v in plan['existing_objects'].items():verify_pin(name,v)
   if len(plan['existing_objects'])!=21:raise ValueError('exact21-original-objects-no-old-consumer')
   command('compile-limits-controls',replace(plan['commands']['compile-limits-controls']))
   known={str(Path(k).resolve())for mapping in [full['source'],full['candidate_source_tool_platform_closure'],plan['extra_inputs'],dependency['measured_header_closure']]for k in mapping}
   control_headers=dep_paths(out/'limits_controls.d',H)
   if any(path not in known for path in control_headers):raise ValueError('authored-control-header-not-admitted')
   r['authored_control_actual_depfile']=pin(out/'limits_controls.d')
   for name in ['authored-limits-controls','new-driver-dependencies']:command(name,replace(plan['commands'][name]))
   summary=(out/'authored-limits-controls.log').read_text()
   if summary.strip()!='authored_limit_controls=12':raise ValueError('exact12-authored-controls')
   closure={name:pin(name)for name in sorted(dep_paths(out/'replay.pre.d',H))}
   known={str(Path(k).resolve())for mapping in [full['source'],full['candidate_source_tool_platform_closure'],plan['extra_inputs'],dependency['measured_header_closure']]for k in mapping}
   if any(name not in known for name in closure):raise ValueError('new-driver-header-not-admitted')
   command('compile-replay',replace(plan['commands']['compile-replay']))
   if dep_paths(out/'replay.o.d',H)!=set(closure):raise ValueError('actual-driver-differs-from-preflight')
   for name,v in closure.items():verify_pin(name,v)
   r['new_driver_actual_depfile']=pin(out/'replay.o.d');r['new_driver_measured_headers']=closure
   command('link-replay',replace(plan['commands']['link-replay']))
   loads={}
   for line in (out/'replay-link.map').read_text().splitlines():
    if line.startswith('LOAD '):
     raw=Path(line[5:].strip());path=(raw if raw.is_absolute()else H/raw).resolve()
     if str(path)not in known and str(path)!=str(out/'replay.o'):raise ValueError('unadmitted-actual-replay-link-input:'+str(path))
     loads[str(path)]=pin(path)
   command('inspect-replay',replace(plan['commands']['inspect-replay']))
   for name,v in dependency['measured_header_closure'].items():verify_pin(name,v)
   for name,v in plan['existing_objects'].items():verify_pin(name,v)
   r.update(status='passed-thin-GNU-replay-build-and-ELF-only',elf=pin(out/'walkthu_replay'),elf_path=str(out/'walkthu_replay'),actual_link_inputs=loads,reused_original_objects=21,new_driver_objects=1,math_objects_compiled=0,authored_limit_controls=12,estimator_executed=False)
  elif plan['stage']=='run-source-paced-GNU-case':
   if not all([a.prepared_case,a.case_sha256,a.host_elf,a.host_sha256]):raise ValueError('actual-case-and-new-replay-ELF-required')
   if admission.get('case_sha256')!=a.case_sha256 or admission.get('host_elf_sha256')!=a.host_sha256:raise ValueError('exact-root-artifacts')
   for key,status,artifact,wanted in [('host_build','passed-thin-GNU-replay-build-and-ELF-only','elf',a.host_sha256),('case_preparation','passed-public-case-preparation-only','case',a.case_sha256)]:
    witness=admission[key];prior=read_json(witness['path'],witness['sha256'])
    if prior['status']!=status or prior['source_post_guard']is not True or prior[artifact]['sha256']!=wanted or prior['parent_plan_sha256']!=plan['parent_plan']['sha256']:raise ValueError('actual-exact-stage-prerequisite')
   if sha(a.host_elf)!=a.host_sha256 or sha(a.prepared_case)!=a.case_sha256:raise ValueError('actual-artifact-drift')
   private=out/'models';private.mkdir(mode=0o700)
   command('source-paced-consumer',[str(a.host_elf),str(a.prepared_case),a.case_sha256,str(private)])
   body=(H/'validate_stream.py').read_bytes()
   if hashlib.sha256(body).hexdigest()!=plan['extra_inputs'][str(H/'validate_stream.py')]['sha256']:raise ValueError('preimport-validator')
   module=types.ModuleType('actual_source_paced_validator');exec(compile(body,str(H/'validate_stream.py'),'exec'),module.__dict__)
   case=json.loads(a.prepared_case.read_bytes());decl=case['model']['declaration'];db=Path(decl['path']).read_bytes()
   if hashlib.sha256(db).hexdigest()!=decl['sha256']or len(db)!=decl['bytes']:raise ValueError('independent-declaration')
   vb=Path(plan['original_validator']).read_bytes()
   if hashlib.sha256(vb).hexdigest()!=full['source'][plan['original_validator']]['sha256']:raise ValueError('unchanged-CABI-validator')
   original=types.ModuleType('original_core_validator');exec(compile(vb,plan['original_validator'],'exec'),original.__dict__)
   validation=module.validate(out/'source-paced-consumer.log',case,a.case_sha256,a.host_sha256,json.loads(db),original.validate)
   (out/'validation.json').write_text(json.dumps(validation,indent=2)+'\n');r.update(status='passed-source-paced-GNU-core-only',validation={k:v for k,v in validation.items()if k not in ['raw_validation']},validation_sha256=sha(out/'validation.json'),submitted_frames=601,Android_executed=False,native_qualified=False,physical_accuracy=None)
  else:raise ValueError('fixed-supported-stage')
  guard()
  for name,v in closure.items():verify_pin(name,v)
  r['source_post_guard']=True;r['disk_bytes']=disk()
 except BaseException as e:
  r.update(status='failed',error={'type':type(e).__name__,'reason':str(e)[:800]})
  for row in r['phases']:
   if row['status']=='started':row['status']='failed-or-unknown-after-start'
 finally:
  work_open=False
  signal.signal(signal.SIGTERM,signal.SIG_IGN);signal.signal(signal.SIGINT,signal.SIG_IGN);terminate()
  try:r['final_cleanup']=reaper.cleanup_adopted()if reaper else {'remaining_owned_children':None}
  except BaseException as e:r['final_cleanup']={'remaining_owned_children':None,'error':type(e).__name__}
  r['final_groups']=[group(pg)for pg in groups]
  if r['final_cleanup']['remaining_owned_children']is None or r['final_cleanup']['remaining_owned_children']or any(g['absent']is not True for g in r['final_groups']):r['status']='failed'
  try:bound(False);sample(True)
  except BaseException as e:r['status']='failed';r['final_guard_error']=type(e).__name__
  save()
 try:bound(False);sample(True);disk()if plan else None
 except BaseException as e:r['status']='failed';r['post_publication_guard_error']=type(e).__name__;save()
 terminal={'status':r['status'],'receipt_sha256':sha(out/'receipt.json'),'post_publication_s_lower_bound':time.monotonic()-START,'cumulative_post_publication_s_lower_bound':charged+time.monotonic()-START,'actual_exit_required':True,'native_qualified':False};print(json.dumps(terminal),flush=True)
 try:bound(False);sample(True)
 except BaseException:return 1
 return 0 if r['status'].startswith('passed-')else 1
if __name__=='__main__':raise SystemExit(main())
