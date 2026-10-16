"""MIT. Bounded policy controls/causal leaf evaluation; no numerical execution."""
import argparse,ctypes,hashlib,importlib.util,json,math,os,resource,signal,subprocess,sys,time,uuid
from pathlib import Path
HERE=Path(__file__).resolve().parent
BASE=HERE.parent

def main():
 start=time.monotonic();sys.dont_write_bytecode=True;sys.path.insert(0,str(BASE))
 parser=argparse.ArgumentParser();parser.add_argument('action',choices=['controls']);parser.add_argument('--plan-sha256',required=True);args=parser.parse_args()
 folder=Path('/tmp/walkthu-basalt-frontend-pipeline-external')/('wasi-'+args.action+'-'+str(uuid.uuid4()));folder.mkdir(parents=True)
 r={'status':'pending','action':args.action,'plan_sha256':args.plan_sha256,'output':str(folder),'whole_cap_s':120,'numerical_execution':False,'ground_truth_read':False,'native_qualified':False,'contention':'small pure source controls/leaf evaluation may share CPU2 with parent-authorized lint/types; no latency claim','expected_client_controls':10,'future_native_parity_packets_unrun':48}
 save=lambda:(folder/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
 save();plan=None;runner=None;child=None
 def sha(p):
  d=hashlib.sha256()
  with Path(p).open('rb')as f:
   for b in iter(lambda:f.read(65536),b''):
    if time.monotonic()-start>=120:raise TimeoutError('whole-hash-deadline')
    d.update(b)
  return d.hexdigest()
 def verify():
  for v in plan['sources']+plan['inputs']+list(plan['runtime'].values()):
   p=Path(v['path'])
   if str(p.resolve())!=v['realpath']or p.stat().st_size!=v['bytes']or sha(p)!=v['sha256']:raise ValueError('exact-source-and-sealed-input-identity')
 def disk():
  used=sum(p.stat().st_size for p in folder.rglob('*')if p.is_file());stat=os.statvfs(folder)
  if used>128*1024**2 or stat.f_bavail*stat.f_frsize<512*1024**2:raise ValueError('disk-cap-or-reserve')
  return used
 try:
  def alarm(*_):raise TimeoutError('inclusive-policy-stage-deadline')
  def interrupted(*_):raise InterruptedError('caller-interrupted')
  signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGINT,interrupted);signal.signal(signal.SIGALRM,alarm);signal.alarm(max(1,math.ceil(110-(time.monotonic()-start))))
  if sha(HERE/'plan.json')!=args.plan_sha256:raise ValueError('plan-identity')
  plan=json.loads((HERE/'plan.json').read_text())
  for name in ['controls.py','build.py','freeze.py','prepare_host.py']:compile((HERE/name).read_text(),str(HERE/name),'exec')
  r['actual_python_syntax_controls']=4
  spec=importlib.util.spec_from_file_location('original_cleanup',BASE/'run.py');runner=importlib.util.module_from_spec(spec);spec.loader.exec_module(runner)
  if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or runner.children():raise ValueError('fresh-subreaper-required')
  verify();r['pre_guard_passed']=True;disk();save()
  argv=[plan['runtime']['node']['path'],'--experimental-strip-types']+(['--test',str(HERE/'client.test.mjs')]if args.action=='controls'else[str(HERE/'replay.mjs'),str(HERE/'plan.json'),str(folder)])
  r['argv']=argv;r['actual_affinity']=sorted(os.sched_getaffinity(0));r['child_status']='starting';save()
  def limits():resource.setrlimit(resource.RLIMIT_FSIZE,(33554432,33554432));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
  before=time.monotonic()
  with(folder/'stdout.txt').open('xb')as log:
   child=subprocess.Popen(argv,cwd=HERE,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'})
   r['pid']=child.pid;r['child_status']='started';save()
   try:r['exit_code']=child.wait(timeout=min(100,110-(time.monotonic()-start)-4))
   finally:
    r['remaining_owned']=runner.clean(child)
    try:os.killpg(child.pid,0);r['group_absent']=False
    except ProcessLookupError:r['group_absent']=True
    r['child_wall_s']=time.monotonic()-before
  child=None;disk()
  if r.get('exit_code')!=0 or r['remaining_owned']or not r['group_absent']:raise ValueError('policy-child-or-cleanup-failure')
  r['child_status']='passed'
  if args.action=='replay':
   r['leaf_summary']=json.loads((folder/'leaf-summary.json').read_text())
   if r['leaf_summary']['status']!='passed' or r['leaf_summary']['processed']!=610:raise ValueError('whole-leaf-evaluation-required')
  r['status']='passed'
 except BaseException as e:r.update(status='failed',error_type=type(e).__name__,reason=str(e)[:256])
 finally:
  signal.alarm(0)
  try:
   if runner:r['final_owned']=runner.clean(child)
   if plan is None or runner is None:raise ValueError('no-verified-plan')
   signal.alarm(max(1,math.ceil(120-(time.monotonic()-start))));verify();r['post_guard_passed']=True;r['disk_bytes']=disk()
   if r['final_owned']:r['status']='failed'
  except BaseException as e:r.update(status='failed',post_guard_error=type(e).__name__)
  signal.alarm(0);r['retained_files']={p.name:{'bytes':p.stat().st_size,'sha256':sha(p)}for p in folder.iterdir()if p.is_file()and p.name!='receipt.json'}
  r['wall_s']=time.monotonic()-start
  if r['wall_s']>120:r.update(status='failed',whole_cap_exceeded=True)
  save();tail=time.monotonic()-start
  if tail>120:r.update(status='failed',post_publication_s=tail);save()
 print(json.dumps({'status':r['status'],'wall_s':time.monotonic()-start,'output':str(folder)}));return 0 if r['status']=='passed'else 1
if __name__=='__main__':raise SystemExit(main())
