"""MIT. One resource-watched qualification, no compiler/front-end/GT or registry edits."""
from pathlib import Path
import argparse,ctypes,hashlib,json,os,resource,signal,subprocess,sys,time
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parents[1]/'basalt-solver-health'))
sys.path.insert(0,str(HERE.parents[1]/'basalt-solver-health/continuity'))
from run_trace import cleanup,children
from resource_watch import ResourceWatch
BASE=Path('/tmp/walkthu-basalt-generic-context-external')
FORBIDDEN={'NODE_OPTIONS','NODE_PATH','LD_PRELOAD'}
def sha(p):
 h=hashlib.sha256()
 with Path(p).open('rb')as f:
  for b in iter(lambda:f.read(65536),b''):h.update(b)
 return h.hexdigest()
def bounded_bytes(folder):
 total=0;count=0
 for p in folder.rglob('*'):
  if p.is_symlink():raise ValueError('output-symlink')
  if p.is_file():
   total+=p.stat().st_size;count+=1
   if total>512*1024**2 or count>64:raise ValueError('bounded-output')
 return total
def main():
 start=time.monotonic();c=argparse.ArgumentParser();c.add_argument('--plan',required=True,type=Path);c.add_argument('--sha256',required=True);c.add_argument('--output',required=True,type=Path);a=c.parse_args();folder=a.output
 if not folder.is_absolute()or folder.parent!=BASE or folder.exists()or any(p.is_symlink()for p in [BASE,*BASE.parents]):raise ValueError('fresh-external-output')
 folder.mkdir();r={'status':'pending','passed':False,'plan_sha256':a.sha256,'whole_cap_s':600,'execution_cap_s':540,'expected_public_emissions':1202,'expected_authored_emissions':6,'production_registry_admitted':False,'GT_read':False,'steps':{n:{'status':'not-executed'}for n in ['metadata-controls','actual-controls','tracking240','exploratory480']}};child=None;plan=None;watch=None
 def save():(folder/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
 def verify():
  if sha(a.plan)!=a.sha256:raise ValueError('plan-drift')
  values={}
  for item in plan['inputs']:
   p=Path(item['path'])
   if(p.is_symlink()and item.get('realpath')!=str(p.resolve()))or not p.is_file()or p.stat().st_size!=item['bytes']or sha(p)!=item['sha256']:raise ValueError('input-source-drift')
   if str(p)in values and values[str(p)]!=item['sha256']:raise ValueError('pin-conflict')
   values[str(p)]=item['sha256']
  for name,target in plan['compiled_alias_realpaths'].items():
   if str(Path(name).resolve())!=target:raise ValueError('compiled-tool-header-alias-drift')
  return values
 def stop(*_):raise InterruptedError('caller-interrupted')
 def deadline(*_):raise TimeoutError('whole-execution-cleanup-reserve')
 def command(name,argv,cap):
  nonlocal child
  row=r['steps'][name];t=time.monotonic();remaining=540-(t-start)
  if remaining<4:raise TimeoutError('no-execution-budget')
  watch.sample('pre-'+name);row.update(status='pending',command=argv);save()
  with(folder/(name+'.txt')).open('x')as out:
   def limits():resource.setrlimit(resource.RLIMIT_CORE,(0,0));resource.setrlimit(resource.RLIMIT_FSIZE,(256*1024**2,256*1024**2))
   child=subprocess.Popen(argv,cwd=HERE,stdout=out,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={**{k:v for k,v in os.environ.items()if k not in FORBIDDEN},'OMP_NUM_THREADS':'1','OPENBLAS_NUM_THREADS':'1','PYTHONDONTWRITEBYTECODE':'1'})
   row['pid']=child.pid;save()
   try:
    end=t+min(cap,remaining-4)
    while True:
     watch.sample('owned-'+name);bounded_bytes(folder)
     if time.monotonic()>=end:raise TimeoutError('stage-cap')
     try:row['exit_code']=child.wait(timeout=min(.5,max(.001,end-time.monotonic())));break
     except subprocess.TimeoutExpired:pass
   finally:
    row['remaining_owned']=cleanup(child)
    try:os.killpg(child.pid,0);row['group_absent']=False
    except ProcessLookupError:row['group_absent']=True
    row['wall_s']=time.monotonic()-t;row['status']='passed'if row.get('exit_code')==0 and row['group_absent']and not row['remaining_owned']else'failed';child=None;save()
  if row['status']!='passed':raise RuntimeError('stage-failed')
 save()
 try:
  signal.signal(signal.SIGTERM,stop);signal.signal(signal.SIGINT,stop);signal.signal(signal.SIGALRM,deadline);signal.alarm(590)
  if sha(a.plan)!=a.sha256:raise ValueError('caller-plan')
  plan=json.loads(a.plan.read_text())
  if plan['schema']!='basalt-generic-context-public-qualification-plan-v1'or plan['whole_s']!=600 or plan['expected_public_emissions']!=1202:raise ValueError('fixed-plan')
  if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or children():raise ValueError('fresh-subreaper')
  r['actual_affinity']=sorted(os.sched_getaffinity(0));r['removed_ambient_variable_names']=sorted(k for k in FORBIDDEN if k in os.environ);r['source_before']=verify();watch=ResourceWatch(folder);watch.sample('preflight');save()
  node=[plan['node']['path'],'--max-old-space-size=512']
  control_start=time.monotonic()
  command('metadata-controls',[plan['python']['path'],'-B',str(HERE/'test_metadata.py')],min(10,45-(time.monotonic()-control_start)))
  command('actual-controls',node+[str(HERE/'controls.mjs'),str(a.plan.resolve()),str(folder)],45-(time.monotonic()-control_start))
  actual=json.loads((folder/'actual-controls.json').read_text());r['actual_controls']=actual
  if not actual['passed']or actual['authoredEmissions']!=6:raise ValueError('actual-control-denominator')
  for label in ['tracking240','exploratory480']:
   command(label,node+[str(HERE/'case.mjs'),str(a.plan.resolve()),label,str(folder/label)],225)
   summary=json.loads((folder/label/'report.json').read_text());r['steps'][label]['summary']=summary
   if summary['status']!='completed-matched-generic-context-qualification'or not summary['disposed']or any(summary[k]!=601 for k in ['completed','numericalParity','completeCertificates','contextMatches']):raise ValueError('public-parity-denominator')
  r.update(status='completed-generic-context-public-qualification',passed=True)
 except BaseException as e:r.update(status='failed',passed=False,error_type=type(e).__name__,failure_reason=str(e)if str(e).replace('-','').isalnum()and len(str(e))<100 else'external-details-only')
 finally:
  signal.alarm(0);r['remaining_owned']=cleanup(child)
  try:
   signal.alarm(max(1,int(600-(time.monotonic()-start))))
   if plan is None:raise ValueError('no-plan')
   r['source_after']=verify();r['source_unchanged']=r.get('source_before')==r['source_after'];r['total_output_bytes']=bounded_bytes(folder)
   if not r['source_unchanged']:r.update(status='failed',passed=False)
  except BaseException as e:r.update(status='failed',passed=False,postguard_error=type(e).__name__)
  finally:signal.alarm(0)
  if watch:r['resource_guard']=watch.summary
  r['elapsed_s']=time.monotonic()-start
  if r['elapsed_s']>=600 or r['remaining_owned']:r.update(status='failed',passed=False)
  save();r['post_publication_checkpoint_s']=time.monotonic()-start;save()
 print(json.dumps({'status':r['status'],'passed':r['passed'],'elapsed_s':r['elapsed_s'],'output':str(folder)}));return 0 if r['passed']else 1
if __name__=='__main__':raise SystemExit(main())
