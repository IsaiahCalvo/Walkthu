"""MIT. <=180s authored contracts and actual NDK object compilation, never a backend run."""
import argparse,hashlib,json,os,resource,shlex,signal,stat,subprocess,sys,time,types
from pathlib import Path
START=time.monotonic();HERE=Path(__file__).resolve().parent
def sha(p):
 h=hashlib.sha256()
 with Path(p).open('rb')as f:
  for b in iter(lambda:f.read(1048576),b''):h.update(b)
 return h.hexdigest()
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--plan-sha256',required=True);p.add_argument('--output',type=Path,required=True);p.add_argument('--admission',type=Path,required=True);p.add_argument('--admission-sha256',required=True);a=p.parse_args()
 out=a.output.absolute();base=Path('/workspace/scratch/native-basalt-jni-external')
 if out.parent!=base or out.exists()or any(q.is_symlink()for q in [base,*base.parents]):raise ValueError('fresh-owned-output')
 out.mkdir(parents=True);r={'schema':'walkthu-native-jni-contract-smoke/v1','status':'pending','phases':[], 'backend_executed':False,'Android_executed':False,'native_qualified':False,'whole_cap_s':180,'memory':[]};child=None;groups=[];helper=None;baseline=None;plan=None;charged=0.0
 def save():r['elapsed_s_lower_bound']=time.monotonic()-START;r['prior_charged_wall_s']=charged;r['cumulative_elapsed_s_lower_bound']=charged+r['elapsed_s_lower_bound'];(out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
 def bound(work=True):
  if charged+time.monotonic()-START>=(170 if work else 180):raise TimeoutError('work-or-whole-bound')
  total=0
  for q in out.rglob('*'):
   try:state=q.lstat()
   except FileNotFoundError:continue # compiler-owned temporary already removed
   if stat.S_ISLNK(state.st_mode):raise RuntimeError('owned-output-symlink')
   if stat.S_ISREG(state.st_mode):total+=state.st_size
  if total>64*1024**2:raise RuntimeError('output-cap64MiB')
  if os.statvfs(out).f_bavail*os.statvfs(out).f_frsize<128*1024**2:raise RuntimeError('overlay-reserve128MiB')
  if os.statvfs('/tmp').f_bavail*os.statvfs('/tmp').f_frsize<512*1024**2:raise RuntimeError('tmp-reserve512MiB')
  cg=Path('/sys/fs/cgroup');s=dict((k,int(v))for k,v in map(str.split,(cg/'memory.stat').read_text().splitlines()));events=dict((k,int(v))for k,v in map(str.split,(cg/'memory.events').read_text().splitlines()))
  m={'at_s':time.monotonic()-START,'conservative_bytes':sum(s.get(k,0)for k in ['anon','shmem','kernel','file_dirty','file_writeback']),'current_bytes':int((cg/'memory.current').read_text()),'oom':events.get('oom',0),'oom_kill':events.get('oom_kill',0)};r['memory'].append(m)
  if m['conservative_bytes']>=15*1024**3 or baseline and any(m[k]>baseline[k]for k in ['oom','oom_kill']):raise RuntimeError('sampled-shared-memory-or-oom-stop')
  return m
 def identities(plan):
  if sha(HERE/'smoke-plan.json')!=a.plan_sha256:raise ValueError('plan-drift')
  for name,v in plan['source_and_tools'].items():
   q=Path(name)
   if str(q.resolve())!=v['realpath']or q.stat().st_size!=v['bytes']or sha(q)!=v['sha256']:raise ValueError('source-or-tool-drift:'+name)
 def stop(*_):raise InterruptedError('owned-signal')
 def group_state(pg):
  try:os.killpg(pg,0);return {'pgid':pg,'absent':False}
  except ProcessLookupError:return {'pgid':pg,'absent':True}
  except BaseException as e:return {'pgid':pg,'absent':None,'error':type(e).__name__}
 save()
 try:
  signal.signal(signal.SIGTERM,stop);signal.signal(signal.SIGINT,stop)
  body=(HERE/'smoke-plan.json').read_bytes()
  if hashlib.sha256(body).hexdigest()!=a.plan_sha256:raise ValueError('reviewed-plan-required')
  plan=json.loads(body);charged=plan['prior_charged_wall_s']
  if charged!=19.960:raise ValueError('exact-failed-invocation-charge')
  prior=plan['prior_failed_attempt'];pb=Path(prior['path']).read_bytes()
  if hashlib.sha256(pb).hexdigest()!=prior['sha256']:raise ValueError('exact-failed-receipt')
  previous=json.loads(pb)
  if previous['status']!='failed'or previous['source_pre_guard']is not True or previous['source_post_guard']is not True or previous['final_cleanup']['remaining_owned_children']or any(g['absent']is not True for g in previous['final_groups']):raise ValueError('original-failure-and-cleanup-required')
  ab=a.admission.read_bytes()
  if hashlib.sha256(ab).hexdigest()!=a.admission_sha256:raise ValueError('actual-root-admission-bytes')
  admission=json.loads(ab)
  if admission.get('released')is not True or admission.get('source_plan_sha256')!=a.plan_sha256:raise ValueError('exact-root-v2-contract-release')
  if str(Path(sys.executable).resolve())!=plan['python']or plan['whole_cap_s']!=180:raise ValueError('exact-interpreter-and-bound')
  (out/'tmp').mkdir(mode=0o700)
  os.sched_setaffinity(0,{0});r['actual_affinity']=sorted(os.sched_getaffinity(0));identities(plan);baseline=bound();r['source_pre_guard']=True
  if type(admission.get('other_future_growth_bytes'))is not int or admission['other_future_growth_bytes']<0 or baseline['conservative_bytes']+512*1024**2+admission['other_future_growth_bytes']>=15*1024**3:raise RuntimeError('contract-512MiB-forecast-does-not-fit')
  # The proven reaper is read and authenticated before its Python code executes.
  v=plan['reaper'];b=Path(v['path']).read_bytes()
  if hashlib.sha256(b).hexdigest()!=v['sha256']:raise ValueError('reaper-source-drift')
  helper=types.ModuleType('native_jni_owned_reaper');exec(compile(b,v['path'],'exec'),helper.__dict__);r['ownership']=helper.enable_subreaper()
  if helper.children():raise RuntimeError('fresh-owner-already-has-children')
  for job in plan['commands']:
   bound();row={'name':job['name'],'status':'started','cap_s':job['cap_s']};r['phases'].append(row);save();at=time.monotonic()
   argv=[s.replace('@OUT@',str(out))for s in job['argv']];row['argv']=argv
   def limits():
    resource.setrlimit(resource.RLIMIT_CORE,(0,0));resource.setrlimit(resource.RLIMIT_FSIZE,(32*1024**2,32*1024**2));resource.setrlimit(resource.RLIMIT_AS,(2*1024**3,2*1024**3))
   env={k:v for k,v in os.environ.items()if k not in ['CPATH','CPLUS_INCLUDE_PATH','C_INCLUDE_PATH','LIBRARY_PATH','LD_PRELOAD','JAVA_TOOL_OPTIONS','_JAVA_OPTIONS','NODE_OPTIONS','NODE_PATH']};env['TMPDIR']=str(out/'tmp')
   with (out/(job['name']+'.log')).open('xb')as log:
    child=subprocess.Popen(argv,cwd=HERE,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env=env)
    groups.append(child.pid);row['pid']=child.pid
    try:
     deadline=at+min(job['cap_s'],max(.1,170-charged-(time.monotonic()-START)))
     while child.poll()is None:
      bound()
      if time.monotonic()>=deadline:raise TimeoutError('command-cap:'+job['name'])
      time.sleep(.5)
     row['exit_code']=child.returncode
    finally:
     for sig in [signal.SIGTERM,signal.SIGKILL]:
      try:os.killpg(child.pid,sig)
      except ProcessLookupError:pass
     try:row['exit_code']=child.wait(timeout=3)
     except BaseException as e:row['exit_code']=None;row['wait_unknown']=type(e).__name__;row['status']='failed'
     try:row['cleanup']=helper.cleanup_adopted()
     except BaseException as e:row['cleanup']={'remaining_owned_children':None,'error':type(e).__name__};row['status']='failed'
     row['group']=group_state(child.pid);child=None
     row['wall_s']=time.monotonic()-at;row['log_sha256']=sha(out/(job['name']+'.log'));save()
   if row['exit_code']!=0 or row['wall_s']>job['cap_s']or row['cleanup']['remaining_owned_children']is None or row['cleanup']['remaining_owned_children']or row['group']['absent']is not True:
    row['status']='failed';save();raise RuntimeError('actual-command-failed:'+job['name'])
   row['status']='passed'
  # Reconcile actual consumed contract headers, not only declared candidates.
  actual={}
  for depfile in sorted(out.glob('*.d')):
   deptext=depfile.read_text().replace('\\\n',' ')
   if ':'not in deptext:raise ValueError('actual-contract-depfile-shape')
   paths={str((Path(v)if Path(v).is_absolute()else HERE/v).resolve())for v in shlex.split(deptext.split(':',1)[1])}
   for raw in paths:
    q=Path(raw)
    if q.is_relative_to(out):
     if q.is_symlink()or not q.is_file():raise ValueError('actual-owned-generated-header')
    elif raw not in {str(Path(k).resolve())for k in plan['source_and_tools']}:raise ValueError('unadmitted-actual-contract-header:'+raw)
    actual[raw]={'bytes':q.stat().st_size,'sha256':sha(q)}
  if len(list(out.glob('*.d')))!=5:raise ValueError('exact-five-actual-contract-depfiles')
  r['actual_contract_headers']=actual
  text=(out/'host-controls.log').read_text()
  expected='authored_contract_checks='+str(plan['authored_controls'])+' estimator_executed=false native_qualified=false'
  if expected not in text or text.count('\nok ')+int(text.startswith('ok '))!=plan['authored_controls']:raise RuntimeError('authored-denominator-mismatch')
  import re
  tap=(out/'proof-controls.log').read_text();counts={k:int(re.search(r'^# '+k+r' (\d+)$',tap,re.M).group(1))for k in ['tests','pass','fail','skipped']}
  if counts!={'tests':30,'pass':30,'fail':0,'skipped':0}:raise ValueError('exact30-v2-proof-controls')
  r['proof_control_counts']=counts
  r.update(status='passed-authored-contracts-and-NDK-objects-not-tracking')
 except BaseException as e:r.update(status='failed',error={'type':type(e).__name__,'reason':str(e)[:400]})
 finally:
  signal.signal(signal.SIGTERM,signal.SIG_IGN);signal.signal(signal.SIGINT,signal.SIG_IGN)
  for pg in groups:
   try:os.killpg(pg,signal.SIGKILL)
   except ProcessLookupError:pass
  if child:
   try:r['last_child_exit']=child.wait(timeout=3)
   except BaseException as e:r['last_child_wait_unknown']=type(e).__name__;r['status']='failed'
  try:r['final_cleanup']=helper.cleanup_adopted()if helper else {'remaining_owned_children':None,'scope':'helper admission failed, no commands authorized'}
  except BaseException as e:r['final_cleanup']={'remaining_owned_children':None,'error':type(e).__name__};r['status']='failed'
  r['final_groups']=[group_state(pg)for pg in groups]
  if any(row['absent']is not True for row in r['final_groups']):r['status']='failed'
  if r['final_cleanup']['remaining_owned_children']is None or r['final_cleanup']['remaining_owned_children']or charged+time.monotonic()-START>=180:r['status']='failed'
  if plan is not None and r.get('source_pre_guard'):
   try:identities(plan);r['source_post_guard']=True
   except BaseException as e:r['source_post_guard']=False;r['source_post_error']={'type':type(e).__name__,'reason':str(e)[:400]};r['status']='failed'
  else:r['source_post_guard']=None
  try:r['after_cleanup_resource_sample']=bound(work=False)
  except BaseException as e:r['final_resource_error']=type(e).__name__;r['status']='failed'
  try:r['outputs']={str(q.relative_to(out)):{'bytes':q.stat().st_size,'sha256':sha(q)}for q in out.rglob('*')if q.is_file()and q.name!='receipt.json'}
  except BaseException as e:r['publication_error']=type(e).__name__;r['status']='failed'
  save()
 try:post=bound(work=False)
 except BaseException as e:r['status']='failed';r['post_publication_error']=type(e).__name__;save();post=None
 terminal={'status':r['status'],'receipt_sha256':sha(out/'receipt.json'),'post_publication_s_lower_bound':time.monotonic()-START,'cumulative_post_publication_s_lower_bound':charged+time.monotonic()-START,'after_receipt_resource_sample':post,'within_cap':charged+time.monotonic()-START<180,'tracking':False,'admission':'receipt pass plus matching terminal plus actual exit0 required'}
 print(json.dumps(terminal),flush=True)
 try:bound(work=False)
 except BaseException:return 1
 return 0 if terminal['within_cap']and r['status']=='passed-authored-contracts-and-NDK-objects-not-tracking'and charged+time.monotonic()-START<180 else 1
if __name__=='__main__':raise SystemExit(main())
