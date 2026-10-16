import ctypes,hashlib,importlib.util,json,os,signal,subprocess,time,uuid
from pathlib import Path
ROOT=Path('/workspace/scratch/indoor-jsfeat-long-walk');HERE=ROOT/'experiments/gyro-seeded-flow'
os.sched_setaffinity(0,{2});ctypes.CDLL(None).prctl(36,1,0,0,0)
spec=importlib.util.spec_from_file_location('iteration_runner',HERE/'run.py')
import sys;sys.path.insert(0,str(HERE));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
folder=Path('/tmp/walkthu-gyro-seeded-flow-controls')/str(uuid.uuid4());folder.mkdir(parents=True)
start=time.monotonic();child=None
receipt={'id':folder.name,'status':'pending','passed':False,'whole_cap_s':109,'affinity':sorted(os.sched_getaffinity(0)),'source_commit':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),'prior_failed_attempt_elapsed_s':10.410105966991978,'cumulative_controls_cap_s':120,'plan_sha256':m.sha(HERE/'plan.json'),'steps':[],'groundTruthRead':False,'contention':'root browser CPU0,1; O3 compiler CPU3; no latency qualification'}
save=lambda:(folder/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
save();print(str(folder),flush=True)
try:
 signal.signal(signal.SIGALRM,lambda *_:(_ for _ in ()).throw(TimeoutError('whole-deadline')));signal.alarm(104)
 receipt['source_before']=m.verify(json.loads((HERE/'plan.json').read_text()))
 commands=[['python3','-m','unittest','discover','-s','experiments/gyro-seeded-flow','-p','test_*.py','-v'],[json.loads((HERE/'plan.json').read_text())['runtime']['node']['path'],'--test','experiments/gyro-seeded-flow/rotation-seed.test.mjs','experiments/gyro-seeded-flow/tracker.test.mjs']]
 for i,cmd in enumerate(commands):
  stage={'command':cmd,'status':'pending'};receipt['steps'].append(stage);save();now=time.monotonic()
  with (folder/f'step-{i}.log').open('x') as f:
   child=subprocess.Popen(cmd,cwd=ROOT,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1','OMP_NUM_THREADS':'1','OPENBLAS_NUM_THREADS':'1'},stdout=f,stderr=subprocess.STDOUT,start_new_session=True)
   stage['exit_code']=child.wait(timeout=max(1,101-(time.monotonic()-start)))
  stage['elapsed_s']=time.monotonic()-now;stage['adopted']=m.children();stage['remaining_owned']=m.clean(child);child=None
  stage['status']='passed' if stage['exit_code']==0 and not stage['remaining_owned'] and not stage['adopted'] else 'failed';save()
  if stage['status']!='passed':raise ValueError('focused-stage-failed')
 receipt['passed']=True;receipt['status']='completed'
except BaseException as e:
 receipt['status']='failed';receipt['error_type']=type(e).__name__
finally:
 signal.alarm(0);receipt['remaining_owned']=m.clean(child)
 try:receipt['source_after']=m.verify(json.loads((HERE/'plan.json').read_text()));receipt['source_unchanged']=receipt['source_before']==receipt['source_after']
 except BaseException as e:receipt['source_unchanged']=False;receipt['post_error_type']=type(e).__name__
 receipt['elapsed_s']=time.monotonic()-start
 receipt['artifacts']=[{'name':p.name,'sha256':m.sha(p),'bytes':p.stat().st_size}for p in folder.glob('*.log')]
 if receipt['remaining_owned'] or not receipt['source_unchanged'] or receipt['elapsed_s']>109:receipt['passed']=False;receipt['status']='failed'
 save();print(json.dumps({'output':str(folder),'passed':receipt['passed'],'elapsed_s':receipt['elapsed_s'],'remaining_owned':receipt['remaining_owned']}),flush=True)
raise SystemExit(0 if receipt['passed'] else 1)
