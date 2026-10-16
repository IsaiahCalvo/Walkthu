"""MIT. Fixed1202 exact-ABI replay, actual lifecycle controls, bounded cleanup."""
from pathlib import Path
import argparse,ctypes,hashlib,json,math,os,resource,signal,subprocess,time,sys
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
from run_trace import cleanup,children
HERE=Path(__file__).resolve().parent

def main():
 start=time.monotonic();cli=argparse.ArgumentParser();cli.add_argument('--plan',required=True,type=Path);cli.add_argument('--sha256',required=True);cli.add_argument('--output',required=True,type=Path);a=cli.parse_args();folder=a.output.resolve();base=Path('/tmp/walkthu-basalt-solver-health-external')
 if folder.parent!=base or folder.exists()or any(p.is_symlink()for p in [base,*base.parents]):raise ValueError('fresh-external-output')
 folder.mkdir(parents=True);r={'status':'pending','passed':False,'expected_emissions':1202,'whole_cap_s':600,'execution_cap_s':540,'steps':{k:{'status':'not-executed'}for k in ['actual-controls','tracking240','exploratory480']},'GT_read':False,'policy_or_default_changes':False};save=lambda:(folder/'receipt.json').write_text(json.dumps(r,indent=2)+'\n');save();plan=None;child=None
 def sha(path):
  h=hashlib.sha256()
  with Path(path).open('rb')as f:
   for b in iter(lambda:f.read(65536),b''):h.update(b)
  return h.hexdigest()
 def verify():
  if sha(a.plan)!=a.sha256:raise ValueError('caller-plan')
  result={}
  pins=plan['sources']+[plan['host'],plan['node'],plan['baselineModule']]
  for case in plan['cases'].values():pins.extend(case[k]for k in ['module','tape','raw','calibration','config','original_summary'])
  for pin in pins:
   p=Path(pin['path'])
   if p.is_symlink()or not p.is_file()or p.stat().st_size!=pin['bytes']or sha(p)!=pin['sha256']:raise ValueError('input-or-source-identity')
   result[str(p)]=pin['sha256']
  return result
 def command(name,argv,cap):
  nonlocal child
  row=r['steps'][name];row.update(status='pending',command=argv);save();t=time.monotonic();remaining=540-(t-start)
  if remaining<=4:raise TimeoutError('no-stage-budget')
  if os.statvfs(folder).f_bavail*os.statvfs(folder).f_frsize<512*1024**2:raise ValueError('disk-reserve')
  with(folder/(name+'.txt')).open('x')as log:
   def limits():resource.setrlimit(resource.RLIMIT_CORE,(0,0));resource.setrlimit(resource.RLIMIT_FSIZE,(256*1024**2,256*1024**2))
   child=subprocess.Popen(argv,cwd=HERE,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={**os.environ,'OMP_NUM_THREADS':'1','OPENBLAS_NUM_THREADS':'1','PYTHONDONTWRITEBYTECODE':'1'});row['pid']=child.pid;save()
   try:row['exit_code']=child.wait(timeout=min(cap,remaining-4))
   except subprocess.TimeoutExpired:row['timed_out']=True
   finally:
    row['remaining_owned']=cleanup(child)
    try:os.killpg(child.pid,0);row['group_absent']=False
    except ProcessLookupError:row['group_absent']=True
    row['wall_s']=time.monotonic()-t;row['status']='passed'if row.get('exit_code')==0 and not row.get('timed_out')and not row['remaining_owned']and row['group_absent']else'failed';child=None;save()
  if row['status']!='passed':raise RuntimeError('step-failed')
 try:
  def interrupted(*_):raise InterruptedError('caller-interrupted')
  def deadline(*_):raise TimeoutError('execution-cap')
  signal.signal(signal.SIGINT,interrupted);signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGALRM,deadline);signal.alarm(540)
  if any(os.environ.get(k)for k in ['NODE_OPTIONS','NODE_PATH','LD_PRELOAD']):raise ValueError('ambient-runtime-input')
  if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or children():raise ValueError('fresh-subreaper')
  if sha(a.plan)!=a.sha256:raise ValueError('caller-plan')
  plan=json.loads(a.plan.read_text());r['plan_sha256']=a.sha256;r['actual_affinity']=sorted(os.sched_getaffinity(0));r['source_before']=verify();save()
  command('actual-controls',[plan['node']['path'],'--max-old-space-size=512',str(HERE/'actual.mjs'),str(a.plan.resolve()),str(folder)],45)
  check=json.loads((folder/'actual-controls.json').read_text());r['actual_controls']=check
  if check['passed']is not True:raise ValueError('actual-lifecycle-controls')
  for label in ['tracking240','exploratory480']:
   command(label,[plan['node']['path'],'--max-old-space-size=512',str(HERE/'replay.mjs'),str(a.plan.resolve()),label,str(folder/label)],225)
   result=json.loads((folder/label/'report.json').read_text());r['steps'][label]['summary']=result
   if result['status']!='completed-exact-continuity-source-replay'or any(result[k]!=601 for k in ['completed','numericalParity','completeCertificates'])or not result['disposed']:raise ValueError('fixed601-parity-certificate')
  r.update(status='completed-exact-certified-continuity-replay',passed=True)
 except BaseException as e:r.update(status='failed',passed=False,error_type=type(e).__name__,failure_reason=str(e)if str(e).replace('-','').isalnum()and len(str(e))<100 else'external-details-only')
 finally:
  signal.alarm(0);r['remaining_owned']=cleanup(child)
  try:
   if plan is None or time.monotonic()-start>=600:raise TimeoutError('postguard-cap')
   signal.alarm(max(1,math.ceil(600-(time.monotonic()-start))));r['source_after']=verify();r['source_unchanged']=r.get('source_before')==r['source_after']
   if not r['source_unchanged']:r.update(status='failed',passed=False)
  except BaseException as e:r.update(status='failed',passed=False,postguard_error=type(e).__name__)
  finally:signal.alarm(0)
  r['elapsed_s']=time.monotonic()-start;r['total_external_bytes']=sum(p.stat().st_size for p in folder.rglob('*')if p.is_file())
  if r['elapsed_s']>=600 or r['remaining_owned']or r['total_external_bytes']>512*1024**2:r.update(status='failed',passed=False)
  save();r['post_publication_checkpoint_s']=time.monotonic()-start;save()
 print(json.dumps({'status':r['status'],'output':str(folder),'elapsed_s':r['elapsed_s']}));return 0 if r['passed']else 1
if __name__=='__main__':raise SystemExit(main())
