"""MIT. One research-wrapper TU; full cached numerical objects remain immutable."""
from pathlib import Path
import argparse,ctypes,hashlib,json,math,os,resource,shlex,signal,subprocess,time,uuid
from run_trace import cleanup,children
HERE=Path(__file__).resolve().parent

def main():
 start=time.monotonic();cli=argparse.ArgumentParser();cli.add_argument('--sha256',required=True);cli.add_argument('--output',required=True);a=cli.parse_args();folder=Path(a.output).resolve();base=Path('/tmp/walkthu-basalt-solver-health-external')
 if folder.parent!=base or folder.exists()or any(p.is_symlink()for p in[base,*base.parents]):raise ValueError('fresh-build-output')
 folder.mkdir(parents=True);r={'status':'pending','passed':False,'whole_cap_s':600,'execution_cap_s':570,'steps':{},'new_compiled_units':1,'cached_math_objects_count':15,'new_numerical_equations':False,'ground_truth_read':False,'native_qualified':False};save=lambda:(folder/'receipt.json').write_text(json.dumps(r,indent=2)+'\n');save();plan=None;child=None
 def sha(p):
  d=hashlib.sha256()
  with Path(p).open('rb')as f:
   for b in iter(lambda:f.read(65536),b''):
    if time.monotonic()-start>=600:raise TimeoutError('whole-build-cap')
    d.update(b)
  return d.hexdigest()
 def verify():
  result={}
  if sha(HERE/'debug-build-plan.json')!=a.sha256:raise ValueError('caller-build-plan')
  for p,digest in plan['known_sha256'].items():
   if sha(p)!=digest:raise ValueError('cached-source-or-object-identity')
   result[p]=digest
  for pin in plan['sources']:
   p=Path(pin['path'])
   if str(p.resolve())!=pin['realpath']or p.stat().st_size!=pin['bytes']or sha(p)!=pin['sha256']:raise ValueError('source-pin')
   result[str(p)]=pin['sha256']
  return result
 def command(name,argv,cap):
  nonlocal child
  row={'status':'pending','command':argv};r['steps'][name]=row;save();before=time.monotonic();remaining=570-(before-start)
  if remaining<=4:raise TimeoutError('no-child-budget')
  if os.statvfs(folder).f_bavail*os.statvfs(folder).f_frsize<512*1024**2:raise ValueError('disk-reserve')
  with(folder/(name+'.txt')).open('x')as log:
   def limits():resource.setrlimit(resource.RLIMIT_FSIZE,(64*1024**2,64*1024**2));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
   child=subprocess.Popen(argv,cwd=HERE,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1','OMP_NUM_THREADS':'1','OPENBLAS_NUM_THREADS':'1'});row['pid']=child.pid;save()
   try:row['exit_code']=child.wait(timeout=min(cap,remaining-4))
   except subprocess.TimeoutExpired:row['timed_out']=True
   finally:
    row['remaining_owned']=cleanup(child)
    try:os.killpg(child.pid,0);row['group_absent']=False
    except ProcessLookupError:row['group_absent']=True
    row['wall_s']=time.monotonic()-before;row['status']='passed'if row.get('exit_code')==0 and not row.get('timed_out')and not row['remaining_owned']and row['group_absent']else'failed';save();child=None
  if row['status']!='passed':raise RuntimeError('build-step-failed')
 try:
  def interrupt(*_):raise InterruptedError('caller-interrupted')
  def timeout(*_):raise TimeoutError('build-deadline')
  signal.signal(signal.SIGINT,interrupt);signal.signal(signal.SIGTERM,interrupt);signal.signal(signal.SIGALRM,timeout);signal.alarm(max(1,math.ceil(570-(time.monotonic()-start))))
  if any(os.environ.get(k)for k in['CPATH','CPLUS_INCLUDE_PATH','C_INCLUDE_PATH','LIBRARY_PATH','LD_PRELOAD']):raise ValueError('ambient-compiler-input')
  if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or children():raise RuntimeError('fresh-subreaper')
  if sha(HERE/'debug-build-plan.json')!=a.sha256:raise ValueError('caller-build-plan')
  plan=json.loads((HERE/'debug-build-plan.json').read_text());r['plan_sha256']=a.sha256;r['source_before']=verify();r['actual_affinity']=sorted(os.sched_getaffinity(0));save()
  replace=lambda cmd:[v.replace('@FOLDER@',str(folder))for v in cmd]
  command('pure-source-controls',[plan['node']['path'],'--test',str(HERE/'test_trace.mjs')],45)
  command('sdk-verify',plan['sdk_command'],90)
  (folder/'baseline').mkdir()
  command('original659-exact-relink',replace(plan['baseline_link']),60)
  if sha(folder/'baseline/reactor.wasm')!=plan['baseline_module']['sha256']:raise ValueError('baseline659-byte-difference')
  r['original659_byte_exact_relink']=True;save()
  command('debug-wrapper-compile',replace(plan['compile']),300)
  known={**plan['known_sha256'],**{p['path']:p['sha256']for p in plan['sources']}};known.update({str(Path(p).resolve()):v for p,v in list(known.items())});r['actual_compile_dependencies']={}
  for p in shlex.split((folder/'debug-reactor.d').read_text().replace('\\\n',' ').split(':',1)[1]):
   f=str(Path(p).resolve());digest=sha(f)
   if known.get(f)!=digest:raise ValueError('undeclared-compile-dependency')
   r['actual_compile_dependencies'][f]=digest
  command('debug-wrapper-link',replace(plan['debug_link']),60)
  module={'path':str(folder/'reactor.wasm'),'bytes':(folder/'reactor.wasm').stat().st_size,'sha256':sha(folder/'reactor.wasm')};r['module']=module
  pins={'module':module,'baseline':plan['baseline_module'],'host':plan['host'],'sourceTape':plan['source_tape']};(folder/'actual-pins.json').write_text(json.dumps(pins,indent=2)+'\n');command('actual-debug-and-hardfailure-controls',[plan['node']['path'],str(HERE/'actual_debug_check.mjs'),str(folder/'actual-pins.json'),str(folder)],45)
  actual=json.loads((folder/'actual-debug-check.json').read_text());r['actual_controls']=actual
  if actual['passed']is not True:raise ValueError('actual-debug-controls')
  template=json.loads((HERE/'trace-template.json').read_text());template['module']=module;template['original_module_sha256']=plan['baseline_module']['sha256'];template['cached_math_unchanged']=True;template['research_debug_wrapper_only']=True
  runtime=folder/'runtime-trace-plan.json';runtime.write_text(json.dumps(template,indent=2)+'\n');r['runtime_trace_plan']={'path':str(runtime),'bytes':runtime.stat().st_size,'sha256':sha(runtime)};r.update(passed=True,status='completed-research-debug-wrapper-build')
 except BaseException as e:r.update(status='failed',passed=False,error_type=type(e).__name__,failure_reason=str(e)if str(e).replace('-','').isalnum()and len(str(e))<100 else'unclassified-no-raw-payload')
 finally:
  signal.alarm(0);r['remaining_owned']=cleanup(child)
  try:
   if plan is None or time.monotonic()-start>=600:raise TimeoutError('no-postguard-budget')
   signal.alarm(max(1,math.ceil(600-(time.monotonic()-start))));r['source_after']=verify();r['source_unchanged']=r.get('source_before')==r['source_after']
   if not r['source_unchanged']:r.update(passed=False,status='failed')
  except BaseException as e:r.update(passed=False,status='failed',postguard_error=type(e).__name__)
  finally:signal.alarm(0)
  r['elapsed_s']=time.monotonic()-start;r['total_external_bytes']=sum(p.stat().st_size for p in folder.rglob('*')if p.is_file())
  if r['elapsed_s']>600 or r['remaining_owned']or r['total_external_bytes']>128*1024**2:r.update(passed=False,status='failed')
  save();r['post_publication_checkpoint_s']=time.monotonic()-start;save()
 print(json.dumps({'status':r['status'],'output':str(folder),'elapsed_s':r['elapsed_s']}));return 0 if r['passed']else 1
if __name__=='__main__':raise SystemExit(main())
