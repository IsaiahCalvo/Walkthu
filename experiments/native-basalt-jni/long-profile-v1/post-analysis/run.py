"""MIT. Two explicit bounded saved-post stages; no kernel/GT or data reads in controls."""
import argparse,hashlib,json,os,re,resource,signal,subprocess,time,types
from pathlib import Path
START=time.monotonic();H=Path(__file__).resolve().parent;BASE=Path('/workspace/scratch/native-basalt-jni-external')
def main():
 p=argparse.ArgumentParser();p.add_argument('action',choices=['controls','analyze']);p.add_argument('--plan-sha256',required=True);p.add_argument('--admission',type=Path,required=True);p.add_argument('--admission-sha256',required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args()
 if a.output.parent!=BASE or a.output.exists()or any(x.is_symlink()for x in [BASE,*BASE.parents]):raise ValueError('fresh-owned-output')
 a.output.mkdir(mode=0o700);r={'schema':'walkthu-GNU601-post-stage/v1','status':'pending','action':a.action,'phases':[],'memory':[],'sealedRowsRead':a.action=='analyze','estimatorExecution':False,'GTRead':False};plan=None;child=None;reaper=None;groups=[];baseline=None;charged=0.0
 cap=120 if a.action=='controls'else 180;work=cap-20
 def save():r['elapsed_s_lower_bound']=time.monotonic()-START;r['prior_charged_s']=charged;r['cumulative_s_lower_bound']=charged+time.monotonic()-START;(a.output/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
 def guard(work_only=True):
  if charged+time.monotonic()-START>=(work if work_only else cap):raise TimeoutError('inclusive-whole-budget')
  cg=Path('/sys/fs/cgroup');s=dict((k,int(v))for k,v in map(str.split,(cg/'memory.stat').read_text().splitlines()));e=dict((k,int(v))for k,v in map(str.split,(cg/'memory.events').read_text().splitlines()));m={'conservative_bytes':sum(s.get(k,0)for k in ['anon','shmem','kernel','file_dirty','file_writeback']),'oom':e.get('oom',0),'oom_kill':e.get('oom_kill',0),'at_s':time.monotonic()-START};r['memory'].append(m)
  if m['conservative_bytes']>=15*1024**3 or baseline and any(m[k]>baseline[k]for k in ['oom','oom_kill']):raise RuntimeError('shared-resource-or-OOM-guard')
  return m
 def sha(path):
  h=hashlib.sha256()
  with Path(path).open('rb')as f:
   for b in iter(lambda:f.read(1024**2),b''):guard(False);h.update(b)
  return h.hexdigest()
 def check(v):
  q=Path(v['path'])
  if q.stat().st_size!=v['bytes']or str(q.resolve())!=v['realpath']or sha(q)!=v['sha256']:raise ValueError('exact-file-input-drift')
 def pins():
  if sha(H/'plan.json')!=a.plan_sha256:raise ValueError('same-reviewed-plan')
  for x in plan['pins']:check(x)
  if a.action=='analyze':
   for x in plan['dataPins']:check(x)
 def disk():
  if sum(x.stat().st_size for x in a.output.rglob('*')if x.is_file())>64*1024**2:raise ValueError('output64MiB-cap')
  for path,limit in [(Path('/tmp'),512*1024**2),(BASE,128*1024**2)]:
   st=os.statvfs(path)
   if st.f_bavail*st.f_frsize<limit:raise ValueError('filesystem-reserve')
 def absent(pg):
  try:os.killpg(pg,0);return False
  except ProcessLookupError:return True
 def stop():
  nonlocal child
  for pg in groups:
   for sig in [signal.SIGTERM,signal.SIGKILL]:
    try:os.killpg(pg,sig)
    except ProcessLookupError:pass
  if child:
   try:r['last_child_exit']=child.wait(timeout=3)
   except BaseException as e:r['last_child_wait_unknown']=type(e).__name__;r['status']='failed'
   child=None
 def command(name,argv):
  nonlocal child
  guard();disk();phase={'name':name,'status':'launch-attempted','argv':argv};r['phases'].append(phase);save();began=time.monotonic()
  def limits():resource.setrlimit(resource.RLIMIT_CORE,(0,0));resource.setrlimit(resource.RLIMIT_FSIZE,(64*1024**2,64*1024**2))
  with (a.output/(name+'.log')).open('xb')as log:
   child=subprocess.Popen(argv,cwd=H,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={'PATH':'/usr/bin:/bin','LANG':'C.UTF-8','PYTHONDONTWRITEBYTECODE':'1'});groups.append(child.pid);phase['pid']=child.pid;save()
   while child.poll()is None:guard();disk();time.sleep(.5)
   phase['exit_code']=child.returncode;phase['wall_s']=time.monotonic()-began;phase['group_absent']=absent(child.pid);phase['cleanup']=reaper.cleanup_adopted();child=None
  phase['log_sha256']=sha(a.output/(name+'.log'))
  if phase['exit_code']!=0 or not phase['group_absent']or phase['cleanup']['remaining_owned_children']:phase['status']='failed';raise RuntimeError('actual-command-or-cleanup-failed:'+name)
  phase['status']='passed';save()
 try:
  def interrupted(*_):raise InterruptedError('owned-post-stage-interrupted')
  signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGINT,interrupted)
  b=(H/'plan.json').read_bytes()
  if hashlib.sha256(b).hexdigest()!=a.plan_sha256:raise ValueError('reviewed-source-plan')
  plan=json.loads(b);charged=plan.get('controls_prior_charge_s',0.0)if a.action=='controls'else 0.0
  if type(charged)not in [float,int]or not 0<=charged<120:raise ValueError('finite-preserved-prior-controls-cost')
  ad=a.admission.read_bytes()
  if hashlib.sha256(ad).hexdigest()!=a.admission_sha256:raise ValueError('root-admission-bytes')
  admission=json.loads(ad)
  if admission.get('released')is not True or admission.get('source_plan_sha256')!=a.plan_sha256 or admission.get('action')!=a.action:raise ValueError('exact-separate-stage-release')
  os.sched_setaffinity(0,{0});baseline=guard();forecast=(512 if a.action=='controls'else 768)*1024**2
  future=admission.get('other_future_growth_bytes')
  if type(future)is not int or future<0 or baseline['conservative_bytes']+forecast+future>=15*1024**3:raise RuntimeError('fresh-combined-resource-forecast')
  pins();disk();r['source_pre_guard']=True;r['plan_sha256']=a.plan_sha256;r['admission_sha256']=a.admission_sha256
  rv=plan['reaper'];check(rv);reaper=types.ModuleType('actual_owned_post_reaper');exec(compile(Path(rv['path']).read_bytes(),rv['path'],'exec'),reaper.__dict__);r['ownership']=reaper.enable_subreaper()
  if reaper.children():raise ValueError('fresh-no-children-required')
  node=[plan['tools']['node']['path'],'--max-old-space-size=384'];es=plan['tools']['esbuild']['path']
  if a.action=='controls':
   if plan.get('prior_controls'):
    v=plan['prior_controls'];check(v);old=json.loads(Path(v['path']).read_bytes());port=json.loads((H/'typing-correction.json').read_bytes());body=(H/'controls.ts').read_text();check(plan['prior_control_log'])
    for edit in reversed(port['replacements']):body=body.replace(edit['to'],edit['from'])
    if hashlib.sha256(body.encode()).hexdigest()!=port['original_sha256']or old['status']!='failed'or old.get('authored_counts')!={'tests':24,'pass':24,'fail':0,'skipped':0}:raise ValueError('exact-prior-24-controls-and-type-only-reversal')
    if [v.get('exit_code')for v in old['phases']]!=[0,0,2]or old['final_cleanup']['remaining_owned_children']or any(not g['absent']for g in old['groups']):raise ValueError('actual-prior-control-exits-cleanup')
    r['prior_controls_receipt_sha256']=v['sha256'];r['authored_controls_reused_not_rerun']=True;tap=Path(plan['prior_control_log']['path']).read_text()
   else:
    command('bundle-controls',[es,str(H/'controls.ts'),'--bundle','--platform=node','--target=node22','--outfile='+str(a.output/'controls.cjs')])
    command('authored-controls',[*node,'--test','--test-reporter=tap',str(a.output/'controls.cjs')]);tap=(a.output/'authored-controls.log').read_text()
   counts={k:int(re.search(r'^# '+k+r' (\d+)$',tap,re.M).group(1))for k in ['tests','pass','fail','skipped']};r['authored_counts']=counts
   if counts!={'tests':24,'pass':24,'fail':0,'skipped':0}:raise ValueError('exact24-authored-controls')
   command('post-source-types',[*node,plan['tools']['tsc']['path'],'--noEmit','--strict','--skipLibCheck','--module','ESNext','--moduleResolution','Bundler','--target','ES2022','--lib','ES2022,DOM','--typeRoots',plan['nodeTypeRoots'],'--types','node',str(H/'controls.ts'),str(H/'analyze.ts')])
  else:
   witness=admission['controls_receipt'];check(witness);prior=json.loads(Path(witness['path']).read_bytes())
   if prior['status']!='passed' or prior['action']!='controls'or prior['plan_sha256']!=a.plan_sha256 or prior['final_cleanup']['remaining_owned_children']:raise ValueError('actual-current-controls-first')
   command('bundle-analysis',[es,str(H/'analyze.ts'),'--bundle','--platform=node','--target=node22','--outfile='+str(a.output/'analyze.cjs')])
   command('saved601-post',[*node,str(a.output/'analyze.cjs'),str(H/'plan.json'),a.plan_sha256,str(a.output/'summary.json')])
  pins();r['source_post_guard']=True;r['status']='passed'
 except BaseException as e:r.update(status='failed',error={'type':type(e).__name__,'reason':str(e)[:800]})
 finally:
  signal.signal(signal.SIGTERM,signal.SIG_IGN);stop()
  try:r['final_cleanup']=reaper.cleanup_adopted()if reaper else {'remaining_owned_children':None}
  except BaseException as e:r['final_cleanup']={'remaining_owned_children':None,'error':type(e).__name__}
  r['groups']=[{'pgid':pg,'absent':absent(pg)}for pg in groups]
  if r['final_cleanup']['remaining_owned_children']is None or r['final_cleanup']['remaining_owned_children']or any(not g['absent']for g in r['groups']):r['status']='failed'
  try:guard(False);disk()
  except BaseException as e:r['status']='failed';r['final_guard_error']=type(e).__name__
  save()
 try:guard(False);digest=sha(a.output/'receipt.json');print(json.dumps({'status':r['status'],'receipt_sha256':digest,'post_publication_s_lower_bound':time.monotonic()-START,'cumulative_post_publication_s_lower_bound':charged+time.monotonic()-START,'actual_exit_required':True}),flush=True);guard(False)
 except BaseException:return 1
 return 0 if r['status']=='passed'else 1
if __name__=='__main__':raise SystemExit(main())
