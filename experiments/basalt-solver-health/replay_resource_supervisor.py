"""MIT. Outer live resource guard; never alters the sealed inner replay plan."""
from pathlib import Path
import argparse, ctypes, hashlib, json, os, signal, subprocess, sys, time
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE/'continuity'))
from resource_watch import ResourceWatch
from run_trace import cleanup,children
BASE=Path('/tmp/walkthu-basalt-solver-health-external')
FORBIDDEN_RUNTIME_ENV={'NODE_OPTIONS','NODE_PATH','LD_PRELOAD'}

def runtime_environment(source):
 return {key:value for key,value in source.items()if key not in FORBIDDEN_RUNTIME_ENV}

def sha(path):
 h=hashlib.sha256()
 with Path(path).open('rb')as f:
  for b in iter(lambda:f.read(65536),b''):h.update(b)
 return h.hexdigest()

def bounded_bytes(folder):
 total=0;count=0
 if not folder.exists():return 0
 for p in folder.rglob('*'):
  if p.is_symlink():raise ValueError('output-symlink')
  if p.is_file():
   count+=1;total+=p.stat().st_size
   if count>64 or total>512*1024**2:raise ValueError('output-cap')
 return total

def main():
 start=time.monotonic();parser=argparse.ArgumentParser()
 parser.add_argument('--plan',type=Path,required=True);parser.add_argument('--sha256',required=True)
 a=parser.parse_args();p=None;child=None;watch=None
 if sha(a.plan)!=a.sha256:raise ValueError('caller-guard-plan')
 p=json.loads(a.plan.read_text());folder=Path(p['guard_output']);output=Path(p['replay_output'])
 for f in [folder,output]:
  if not f.is_absolute()or f.parent!=BASE or f.exists()or any(x.is_symlink()for x in[f.parent,*f.parents]):raise ValueError('fresh-guarded-output')
 folder.mkdir();r={'status':'pending','passed':False,'whole_cap_s':600,'inner_execution_cap_s':540,'replay_plan_sha256':p['replay_plan_sha256'],'plan_sha256':a.sha256,'remaining_owned':None};save=lambda:(folder/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
 def verify():
  if sha(a.plan)!=a.sha256:raise ValueError('guard-plan-drift')
  for item in p['inputs']:
   path=Path(item['path'])
   if path.is_symlink()or not path.is_file()or path.stat().st_size!=item['bytes']or sha(path)!=item['sha256']:raise ValueError('guard-source-drift')
 def interrupted(*_):raise InterruptedError('caller-interrupted')
 def deadline(*_):raise TimeoutError('outer-execution-590s-cleanup-reserve10s')
 save()
 try:
  signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGINT,interrupted);signal.signal(signal.SIGALRM,deadline);signal.alarm(590)
  if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or children():raise ValueError('fresh-outer-subreaper')
  verify();r['source_before_verified']=True
  command=json.loads(Path(p['command_file']).read_text())
  if command['replay_plan_sha256']!=p['replay_plan_sha256']or command['command'][-1]!=str(output):raise ValueError('guarded-command-binding')
  watch=ResourceWatch(folder);watch.sample('outer-preflight');r['resource_guard']=watch.summary;save()
  with(folder/'inner-stdout.txt').open('x')as log:
   r['removed_ambient_runtime_variable_names']=sorted(key for key in FORBIDDEN_RUNTIME_ENV if key in os.environ)
   child=subprocess.Popen(command['command'],cwd=command['cwd'],stdout=log,stderr=subprocess.STDOUT,start_new_session=True,env={**runtime_environment(os.environ),'PYTHONDONTWRITEBYTECODE':'1'})
   r['pid']=child.pid;r['command']=command['command'];r['started_utc']=time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime());save()
   while True:
    watch.sample('owned-replay');r['latest_output_bytes']=bounded_bytes(output)
    try:r['exit_code']=child.wait(timeout=.5);break
    except subprocess.TimeoutExpired:pass
  watch.sample('outer-terminal');verify();r['source_after_verified']=True
  inner=json.loads((output/'receipt.json').read_text())
  r['inner_receipt_sha256']=sha(output/'receipt.json');r['inner_status']=inner['status'];r['inner_passed']=inner['passed']
  r['passed']=r['exit_code']==0 and inner['passed']is True and inner['remaining_owned']==[]
  r['status']='completed-resource-guarded-replay'if r['passed']else'failed-inner-replay'
 except BaseException as error:
  r.update(status='failed',passed=False,error_type=type(error).__name__,failure_reason=str(error)if len(str(error))<100 else'external-details-only')
 finally:
  signal.alarm(0)
  # First let the inner owner handle SIGTERM and retire its separate Node PG.
  if child is not None and child.poll()is None:
   try:os.killpg(child.pid,signal.SIGTERM);child.wait(timeout=3)
   except (ProcessLookupError,subprocess.TimeoutExpired):pass
  r['remaining_owned']=cleanup(child)
  if child is not None:
   try:os.killpg(child.pid,0);r['inner_group_absent']=False
   except ProcessLookupError:r['inner_group_absent']=True
  if watch is not None:r['resource_guard']=watch.summary
  try:r['total_output_bytes']=bounded_bytes(output);verify();r['source_after_verified']=True
  except BaseException as error:r.update(passed=False,status='failed',postguard_error=type(error).__name__)
  r['elapsed_s']=time.monotonic()-start
  if r['elapsed_s']>=600 or r['remaining_owned']or r.get('inner_group_absent')is not True:r.update(passed=False,status='failed')
  save();r['post_publication_checkpoint_s']=time.monotonic()-start;save()
 print(json.dumps({'status':r['status'],'passed':r['passed'],'elapsed_s':r['elapsed_s'],'guard_output':str(folder)}));return 0 if r['passed']else 1

if __name__=='__main__':raise SystemExit(main())
