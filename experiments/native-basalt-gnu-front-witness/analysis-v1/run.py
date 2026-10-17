# SPDX-License-Identifier: MIT
"""180s sealed-file witness/policy proof only. No estimator or GT execution."""
import time
START=time.monotonic()
import argparse,hashlib,json,os,resource,subprocess,sys,types
from pathlib import Path
H=Path(__file__).resolve().parent
OWNER=Path('/workspace/scratch/indoor-runtime/experiments/learned-revisit-ambiguity-support/execution-watchdog-v4/run_actual.py')
OWNER_SHA='32f031f6c13aa05fae0b1ae6c2b9f53e9c1b1a8dc34a7f9a91bbbf5cf81107d8'
M=1024**2
def digest(p):
 d=hashlib.sha256()
 with Path(p).open('rb')as f:
  for b in iter(lambda:f.read(M),b''):d.update(b)
 return d.hexdigest()
def read(p,want):
 b=Path(p).read_bytes()
 if hashlib.sha256(b).hexdigest()!=want:raise ValueError('externally-pinned-control-plan')
 return json.loads(b)
def verify(p):
 for path,pin in p['source_pins'].items():
  f=Path(path)
  if f.stat().st_size!=pin['bytes']or str(f.resolve())!=pin['realpath']or digest(f)!=pin['sha256']:raise ValueError('actual-source-tool-drift:'+path)
def worker(a,p):
 out=Path(p['output']);r={'schema':'walkthu-GNU-frontend-analysis-worker/v1','status':'pending','child_exit':1,'source_unchanged':False,'steps':[],'GT_or_estimator_execution':False,'configured_saved_public_case_protocol_read':True,'saved_file_analysis_execution':'not-invoked'}
 def save():(out/'worker.json').write_text(json.dumps(r,indent=2)+'\n')
 save()
 try:
  verify(p)
  for job in p['commands']:
   row={'name':job['name'],'status':'started','argv':job['argv']};r['steps'].append(row)
   if job['name']=='analysis':r['saved_file_analysis_execution']='invocation-pending-outcome-unknown'
   save()
   with(out/(job['name']+'.txt')).open('xb')as log:
    launched=time.monotonic();row.update(launch_monotonic_s=launched,wait_returned=False);save()
    child=subprocess.Popen(job['argv'],cwd=p['cwd'],stdout=log,stderr=subprocess.STDOUT);row['pid']=child.pid;save()
    try:
     code=child.wait(timeout=job['cap_s']);row['wait_returned']=True
    finally:
     observed=time.monotonic();row.update(completion_observed_monotonic_s=observed,observed_wall_s=observed-launched,completion_within_phase=(row['wait_returned']and 0<=observed-launched<job['cap_s']))
     if child.poll()is not None:row['exit_code']=child.returncode
     save()
    if not 0<=observed-launched<job['cap_s']:raise ValueError('analysis-command-completion-observed-at-or-after-deadline')
   row['exit_code']=code
   if code:raise ValueError('actual-controls-command-failed:'+job['name'])
   if job['name']=='bundle':
    meta=json.loads((out/'tests.meta.json').read_bytes());known={v['realpath']for v in p['source_pins'].values()}
    for path in meta['inputs']:
     if str((Path(p['cwd'])/path).resolve())not in known:raise ValueError('unadmitted-actual-bundle-input')
    r['actual_bundle_inputs']=len(meta['inputs'])
   if job['name']=='analysis':
    summary=json.loads((out/'results/summary.json').read_bytes());seal=json.loads((out/'results/completion-seal.json').read_bytes())
    if summary['rawCurrentProofVerified']!=601 or not summary['nativeFullRetirementVerified'] or summary['prefixRecords']!=469 or seal['rawVerifiedRows']!=601 or seal['status']!='all601-raw-witness-policy-and-retirement-verified':raise ValueError('all601-complete-raw-proof-required')
    r.update(summary_sha256=digest(out/'results/summary.json'),completion_seal_sha256=digest(out/'results/completion-seal.json'),frames=601,prefixRecords=469,raw_verified_sha256=seal['rawVerifiedSha256'],raw_verified_bytes=seal['rawVerifiedBytes'],raw_verified_rows=601)
   row['status']='passed';save()
  verify(p);r.update(status='passed',child_exit=0,source_unchanged=True)
 except BaseException as e:r.update(status='failed',error_type=type(e).__name__,error=str(e)[:350])
 save();print(json.dumps({'receipt':str(out/'worker.json'),'sha256':digest(out/'worker.json')}),flush=True);return r['child_exit']
def main():
 q=argparse.ArgumentParser();q.add_argument('--execute',action='store_true');q.add_argument('--plan',required=True);q.add_argument('--sha256',required=True);q.add_argument('--other-growth-bytes',type=int,required=True);q.add_argument('--reserve-basis',required=True);q.add_argument('--worker',action='store_true');a=q.parse_args()
 if not a.execute or a.other_growth_bytes<0 or not 1<=len(a.reserve_basis)<=256:raise ValueError('explicit-own-and-joint-admission')
 p=read(a.plan,a.sha256)
 # Only this small entry source is checked before loading the independently
 # bounded owner; all tool/package/transitive verification is worker child I/O.
 if digest(__file__)!=p['entry_sha256']:raise ValueError('controls-entry-drift')
 if a.worker:return worker(a,p)
 raw=OWNER.read_bytes()
 if hashlib.sha256(raw).hexdigest()!=OWNER_SHA:raise ValueError('exact-v4-owner')
 owner=types.ModuleType('adapter13_owner');owner.__file__=str(OWNER);exec(compile(raw,str(OWNER),'exec'),owner.__dict__)
 hard=resource.getrlimit(resource.RLIMIT_AS)[1]
 if hard!=resource.RLIM_INFINITY:raise ValueError('Node-VM-requires-unlimited-inherited-AS;heap-and-shared-watch-are-separate')
 resource.setrlimit(resource.RLIMIT_AS,(512*M,hard))
 def child_limits():
  os.sched_setaffinity(0,{3});resource.setrlimit(resource.RLIMIT_AS,(hard,hard));resource.setrlimit(resource.RLIMIT_FSIZE,(128*M,128*M));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
 def publish_limits():
  os.sched_setaffinity(0,{3});resource.setrlimit(resource.RLIMIT_AS,(512*M,512*M));resource.setrlimit(resource.RLIMIT_FSIZE,(128*M,128*M));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
 owner.child_limits=child_limits;owner.publisher_limits=publish_limits
 anchor='root.mkdir(exist_ok=True)'
 if owner.BOOTSTRAP.count(anchor)!=1:raise ValueError('bootstrap-anchor')
 owner.BOOTSTRAP=owner.BOOTSTRAP.replace(anchor,'root.mkdir(parents=True,exist_ok=True)')
 for k in ['NODE_OPTIONS','NODE_PATH','PYTHONPATH','PYTHONHOME','LD_PRELOAD','LD_LIBRARY_PATH','TMPDIR'] :os.environ.pop(k,None)
 out=Path(p['output'])
 if out.exists()or any(f.is_symlink()for f in out.parents):raise ValueError('one-shot-exact-fresh-analysis-output')
 def probe(_):
  stat=dict(line.split()for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());events=dict(line.split()for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
  def free(path):s=os.statvfs(path);return s.f_bavail*s.f_frsize
  if not out.exists()and free(out.parent)<352*M:raise ValueError('full192-output-plus160-reserves')
  if out.exists():
   files=[f for f in out.rglob('*')if f.is_file()or f.is_symlink()]
   if any(f.is_symlink()or f.stat().st_size>=128*M for f in files)or sum(f.stat().st_size for f in files)>=192*M:raise ValueError('sealed-analysis-output-cap')
  used=sum(int(stat[k])for k in ['anon','shmem','kernel'])
  return {'forecast':used+512*M+a.other_growth_bytes,'anon_shmem_kernel':used,'own_growth_estimate_bytes':512*M,'other_growth_bytes':a.other_growth_bytes,'reserve_basis':a.reserve_basis,'oom':int(events['oom']),'oom_kill':int(events['oom_kill']),'tmp_free':free('/tmp'),'source_free':free(H),'output_free':free(out)if out.exists()else None}
 argv=[sys.executable,'-B',str(H/'run.py'),'--execute','--plan',str(Path(a.plan).absolute()),'--sha256',a.sha256,'--other-growth-bytes',str(a.other_growth_bytes),'--reserve-basis',a.reserve_basis,'--worker']
 result=owner.supervise(argv,out/'owner',a.sha256,started=START,budgets=(155,10,10,5),probe=probe)
 os.set_blocking(sys.stdout.fileno(),False);body=(json.dumps(result,sort_keys=True)+'\n').encode()
 try:
  if len(body)>8192 or os.write(sys.stdout.fileno(),body)!=len(body):return 1
 except(BlockingIOError,BrokenPipeError):return 1
 return 0 if result['status']=='passed'and time.monotonic()-START<180 else 1
if __name__=='__main__':raise SystemExit(main())
