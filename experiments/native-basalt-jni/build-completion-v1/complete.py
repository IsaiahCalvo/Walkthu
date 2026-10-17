"""MIT. Reconcile already compiled GNU objects/link inputs and inspect the existing ELF; no rebuild."""
import argparse,hashlib,json,os,resource,shlex,signal,subprocess,sys,time,types
from pathlib import Path
START=time.monotonic();BASE=Path('/workspace/scratch/native-basalt-jni-external')
def main():
 p=argparse.ArgumentParser(description=__doc__)
 for n in ['plan','plan-sha256','admission','admission-sha256','output']:p.add_argument('--'+n,required=True)
 a=p.parse_args();out=Path(a.output).absolute()
 if out.parent!=BASE or out.exists()or any(q.is_symlink()for q in [BASE,*BASE.parents]):raise ValueError('fresh-owned-output-required')
 out.mkdir(mode=0o700);plan=None;baseline=None;last=None;child=None;reaper=None;pg=None;work=True
 r={'schema':'walkthu-native-basalt-bounded-stage/v1','status':'pending','stage':'GNU-actual-build-link-metadata-completion','memory':[],'phases':[],'compiler_reruns':0,'linker_reruns':0,'estimator_executed':False,'Android_executed':False,'native_qualified':False}
 def sample(force=False):
  nonlocal last
  now=time.monotonic()
  if not force and last is not None and now-last<.5:return
  cg=Path('/sys/fs/cgroup');s=dict((k,int(v))for k,v in map(str.split,(cg/'memory.stat').read_text().splitlines()));e=dict((k,int(v))for k,v in map(str.split,(cg/'memory.events').read_text().splitlines()))
  m={'at_s':now-START,'conservative_bytes':sum(s.get(k,0)for k in ['anon','shmem','kernel','file_dirty','file_writeback']),'current_bytes':int((cg/'memory.current').read_text()),'oom':e.get('oom',0),'oom_kill':e.get('oom_kill',0),'sample_gap_s':None if last is None else now-last};last=now;r['memory'].append(m)
  if m['conservative_bytes']>=15*1024**3 or baseline and any(m[k]>baseline[k]for k in ['oom','oom_kill']):raise RuntimeError('shared-memory-or-OOM-guard')
  return m
 def bound():
  if time.monotonic()-START>=((plan['work_cap_s']if work else plan['whole_cap_s'])if plan else 120):raise TimeoutError('inclusive-completion-cap')
  sample()
 def digest(path):
  h=hashlib.sha256()
  with Path(path).open('rb')as f:
   for b in iter(lambda:f.read(1024**2),b''):bound();h.update(b)
  return h.hexdigest()
 def pin(path):
  p=Path(path);return {'bytes':p.stat().st_size,'sha256':digest(p),'realpath':str(p.resolve())}
 def read(path,sha):
  b=Path(path).read_bytes()
  if hashlib.sha256(b).hexdigest()!=sha:raise ValueError('exact-same-byte-manifest')
  return json.loads(b)
 def group(g):
  try:os.killpg(g,0);return {'pgid':g,'absent':False}
  except ProcessLookupError:return {'pgid':g,'absent':True}
  except BaseException as e:return {'pgid':g,'absent':None,'error':type(e).__name__}
 def save():
  own=time.monotonic()-START;prior=plan['prior_cumulative_charge_s']if plan else 373.790
  r.update(completion_elapsed_s_lower_bound=own,prior_charged_wall_s=prior,elapsed_s_lower_bound=prior+own,cumulative_elapsed_s_lower_bound=prior+own)
  (out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
 def disk():
  if sum(q.stat().st_size for q in out.rglob('*')if q.is_file())>32*1024**2:raise RuntimeError('bounded-output')
  for path,reserve in [(out,128*1024**2),(Path('/tmp'),512*1024**2)]:
   st=os.statvfs(path)
   if st.f_bavail*st.f_frsize<reserve:raise RuntimeError('filesystem-reserve')
 def guard(full,dep):
  if digest(a.plan)!=a.plan_sha256:raise ValueError('immutable-reviewed-plan')
  for mapping in [full['source'],full['candidate_source_tool_platform_closure'],dep['measured_header_closure'],plan['fixed_inputs']]:
   for path,v in mapping.items():
    if pin(path)!=v:raise ValueError('source-header-actual-artifact-drift:'+path)
 def dep_paths(path,cwd):
  body=Path(path).read_text().replace('\\\n',' ')
  return {str((Path(v)if Path(v).is_absolute()else Path(cwd)/v).resolve())for v in shlex.split(body.split(':',1)[1])}
 save()
 try:
  def stop(*_):raise InterruptedError('owned-stop')
  signal.signal(signal.SIGTERM,stop);signal.signal(signal.SIGINT,stop)
  plan=read(a.plan,a.plan_sha256);full=read(plan['parent_plan']['path'],plan['parent_plan']['sha256']);dep=read(plan['dependency_receipt']['path'],plan['dependency_receipt']['sha256']);old=read(plan['original_receipt']['path'],plan['original_receipt']['sha256']);admission=read(a.admission,a.admission_sha256)
  if admission.get('schema')!='walkthu-native-basalt-execution-admission/v1'or admission.get('released')is not True or admission.get('stage_plan_sha256')!=a.plan_sha256:raise ValueError('explicit-exact-root-admission')
  if str(Path(sys.executable).resolve())!=full['python']:raise ValueError('pinned-interpreter')
  os.sched_setaffinity(0,{0});baseline=sample(True);extra=admission.get('other_future_growth_bytes')
  if type(extra)is not int or extra<0 or baseline['conservative_bytes']+plan['forecast_additional_bytes']+extra>=15*1024**3:raise RuntimeError('fresh-combined-forecast')
  guard(full,dep);disk();r['source_pre_guard']=True
  if old['status']!='failed'or old['error']!=plan['original_error']or old['parent_plan_sha256']!=plan['parent_plan']['sha256']or len(old['phases'])!=2 or any(p['status']!='passed'or p['exit_code']!=0 for p in old['phases'])or len(old.get('actual_compiler_depfiles',{}))!=22:raise ValueError('actual-failed-postlink-with-completed22-compile-dependencies')
  helper=Path(plan['reaper']['path']).read_bytes()
  if hashlib.sha256(helper).hexdigest()!=plan['reaper']['sha256']:raise ValueError('preimport-reaper-pin')
  reaper=types.ModuleType('owned_gnu_completion');exec(compile(helper,plan['reaper']['path'],'exec'),reaper.__dict__);r['ownership']=reaper.enable_subreaper()
  if reaper.children():raise ValueError('fresh-process-has-children')
  host=Path(plan['existing_host']);entries=json.loads((host/'compile_commands.json').read_bytes())
  actual={}
  for ent in entries:
   source=str(Path(ent['file']).resolve());record=old['actual_compiler_depfiles'][source];paths=dep_paths(record['depfile'],ent['directory'])
   if paths!=set(dep['preprocessor_TU_headers'][source])or pin(record['depfile'])!=record['depfile_identity']:raise ValueError('actual22-dependency-proof')
   argv=ent.get('arguments')or shlex.split(ent['command'])
   def signature(values):
    inc=[];defines={};other=[]
    for v in values[1:]:
     if v.startswith('-I'):inc.append(str(Path(v[2:]).resolve()))
     elif v.startswith('-D'):
      key,_,value=v[2:].partition('=')
      if key in defines and defines[key]!=value:raise ValueError('conflicting-compiler-definition')
      defines[key]=value
     elif v.startswith(('-std=','-O','-fexceptions','-frtti','-fPIC','-pthread')):other.append(v)
    return {'compiler':str(Path(values[0]).resolve()),'include_order':inc,'defines':defines,'semantic_flags':sorted(set(other))}
   if signature(argv)!=dep['compile_signatures'][source]:raise ValueError('actual-compile-signature')
   actual[source]=record
  if len(entries)!=22 or len(actual)!=22:raise ValueError('actual22-translation-unit-denominator')
  links={}
  for line in Path(plan['link_map']).read_text().splitlines():
   if line.startswith('LOAD '):
    raw=Path(line[5:].strip());path=str((raw if raw.is_absolute()else host/raw).resolve());links[path]=pin(path)
  if links!=plan['actual_link_inputs']or len(links)!=40:raise ValueError('exact40-actual-link-inputs')
  argv=plan['inspection_argv'];row={'name':'inspect-existing-GNU-ELF','argv':argv,'status':'started'};r['phases'].append(row);save();at=time.monotonic()
  def limits():
   resource.setrlimit(resource.RLIMIT_CORE,(0,0));resource.setrlimit(resource.RLIMIT_AS,(512*1024**2,512*1024**2));resource.setrlimit(resource.RLIMIT_FSIZE,(32*1024**2,32*1024**2))
  with(out/'inspect.log').open('xb')as log:
   child=subprocess.Popen(argv,cwd=out,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={'PATH':'/usr/bin:/bin','LANG':'C.UTF-8','LC_ALL':'C.UTF-8','PYTHONDONTWRITEBYTECODE':'1'});pg=child.pid;row['pid']=pg;save()
   while child.poll()is None:bound();disk();time.sleep(.5)
   row.update(exit_code=child.returncode,wall_s=time.monotonic()-at);child=None
  row['group']=group(pg);row['cleanup']=reaper.cleanup_adopted();row['log_sha256']=digest(out/'inspect.log')
  if row['exit_code']!=0 or row['group']['absent']is not True or row['cleanup']['remaining_owned_children']!=[]:raise RuntimeError('actual-ELF-inspection-or-cleanup-failed')
  row['status']='passed';guard(full,dep);r.update(status='passed-GNU-core-build-and-ELF-only',source_post_guard=True,parent_plan_sha256=plan['parent_plan']['sha256'],plan_sha256=a.plan_sha256,admission_sha256=a.admission_sha256,original_stage_status='failed',original_error=old['error'],original_receipt=plan['original_receipt'],dependency_receipt_sha256=plan['dependency_receipt']['sha256'],actual_compiler_depfiles=actual,actual_link_inputs=links,elf_path=plan['elf_path'],elf=pin(plan['elf_path']),old_actual_configure_and_build_exits=[p['exit_code']for p in old['phases']]);disk()
 except BaseException as e:r.update(status='failed',error={'type':type(e).__name__,'reason':str(e)[:800]})
 finally:
  work=False
  if child:
   for sig in [signal.SIGTERM,signal.SIGKILL]:
    try:os.killpg(child.pid,sig)
    except ProcessLookupError:pass
   try:r['last_child_exit']=child.wait(timeout=3)
   except BaseException as e:r['last_wait_unknown']=type(e).__name__
  try:
   r['final_cleanup']=reaper.cleanup_adopted()if reaper else {'remaining_owned_children':None};r['final_groups']=[group(g)for g in ((plan['original_group_ids']if plan else [])+([pg]if pg else []))]
   if r['final_cleanup']['remaining_owned_children']!=[] or any(g['absent']is not True for g in r['final_groups']):raise RuntimeError('group-or-child-absence-not-proved')
   bound();sample(True);disk()
  except BaseException as e:r.update(status='failed',final_guard_error=type(e).__name__)
  save()
 try:bound();sample(True);disk()
 except BaseException as e:r.update(status='failed',post_publication_guard_error=type(e).__name__);save()
 print(json.dumps({'status':r['status'],'receipt_sha256':hashlib.sha256((out/'receipt.json').read_bytes()).hexdigest(),'completion_post_publication_s_lower_bound':time.monotonic()-START,'cumulative_post_publication_s_lower_bound':(plan['prior_cumulative_charge_s']if plan else 373.790)+time.monotonic()-START,'actual_exit_required':True,'native_qualified':False}),flush=True)
 try:bound();sample(True)
 except BaseException:return 1
 return 0 if r['status']=='passed-GNU-core-build-and-ELF-only'else 1
if __name__=='__main__':raise SystemExit(main())
