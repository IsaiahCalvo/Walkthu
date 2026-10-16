"""Original MIT serial capped actual-estimator WASI build. No downloads or native backend rebuild."""
import argparse,hashlib,json,os,resource,signal,subprocess,time,tarfile,math
from pathlib import Path
from prepare import HERE,UNITS,sha

def run(command,log,seconds):
 before=time.monotonic()
 def limits():
  resource.setrlimit(resource.RLIMIT_FSIZE,(16*1024*1024,16*1024*1024))
  resource.setrlimit(resource.RLIMIT_CORE,(0,0))
 with log.open('w') as output:
  process=subprocess.Popen(command,stdout=output,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits)
  try:code=process.wait(timeout=max(.1,seconds));timeout=False
  except subprocess.TimeoutExpired:
   os.killpg(process.pid,signal.SIGKILL);code=process.wait();timeout=True
 return {'command':list(map(str,command)),'exit_code':code,'timed_out':timeout,'wall_s':time.monotonic()-before,'log_sha256':sha(log)}

def verify_sdk(sdk):
 archive=sdk.parents[1]/'wasi-sdk-27.0-x86_64-linux.tar.gz'
 expected='b7d4d944c88503e4f21d84af07ac293e3440b1b6210bfd7fe78e0afd92c23bc2'
 if sha(archive)!=expected:raise ValueError('SDK archive digest')
 count=0
 with tarfile.open(archive,'r:gz') as tar:
  for entry in tar:
   if not entry.isfile():continue
   target=(sdk.parent/entry.name).resolve()
   if sdk not in target.parents or hashlib.sha256(tar.extractfile(entry).read()).hexdigest()!=sha(target):raise ValueError('SDK extraction changed')
   count+=1
 return {'archive_sha256':expected,'regular_files_verified':count,'compiler_sha256':sha(sdk/'bin/clang++'),
  'compiler_version':subprocess.check_output([str(sdk/'bin/clang++'),'--version'],text=True).strip()}

def budget_anchor(root,prior,now=None):
 now=time.time() if now is None else now
 path=root/'budget-origin.json'
 if path.exists():budget=json.loads(path.read_text())
 elif prior is not None:raise ValueError('retry requires the original persisted budget anchor')
 else:
  budget={'source':'persisted before first SDK/build preflight','first_start_epoch_s':now,'deadline_epoch_s':now+900,'budget_s':900}
  path.write_text(json.dumps(budget,indent=2)+'\n')
 start=budget.get('first_start_epoch_s');end=budget.get('deadline_epoch_s')
 if any(type(value) not in [int,float] or not math.isfinite(value) for value in [start,end]) or end-start!=900 or budget.get('budget_s',900)!=900:raise ValueError('invalid original budget anchor')
 if now<start or now>=end:raise ValueError('original wall budget including amendments exhausted or invalid host clock')
 return budget

def main():
 p=argparse.ArgumentParser();p.add_argument('--cache',required=True);p.add_argument('--external',required=True);p.add_argument('--sdk',required=True);args=p.parse_args()
 cache=Path(args.cache).resolve();root=Path(args.external).resolve();sdk=Path(args.sdk).resolve();port=root/'port'
 prior=json.loads((root/'build.json').read_text()) if (root/'build.json').exists() else None
 budget=budget_anchor(root,prior)
 tool=verify_sdk(sdk)
 prepared=json.loads((root/'prepared.json').read_text())
 if sha(port/'common.h')!=prepared['common_header_sha256']:raise ValueError('common header changed')
 if prepared['protocol_sha256']!=sha(HERE/'protocol.md') or prepared['patch_sha256']!=sha(HERE/'synchronous-observer.patch'):raise ValueError('protocol/patch changed')
 for path,data in prepared['files'].items():
  if sha(path)!=data['patched_sha256']:raise ValueError('prepared source changed')
 for unit,expected in prepared['source_units'].items():
  if sha(cache/'source/src'/unit)!=expected:raise ValueError('source changed')
 includes=[HERE/'shim',port/'include',cache/'source/include',cache/'headers/include',cache/'deps/eigen-extracted/eigen-5.0.1',cache/'deps/sophus-extracted/Sophus-1.24.6',
  cache/'deps/cereal-extracted/cereal-1.3.2/include',cache/'deps/json-extracted/json-3.11.3/include',cache/'deps/magic_enum-extracted/magic_enum-0.9.7/include',cache/'deps/fmt-extracted/fmt-11.1.4/include']
 common=[str(sdk/'bin/clang++'),'-std=c++17','-O1','-g0','-DNDEBUG','-DBASALT_INSTANTIATIONS_DOUBLE','-DEIGEN_DONT_PARALLELIZE','-fwasm-exceptions',*[arg for folder in includes for arg in ['-I',str(folder)]]]
 link=['-Wl,--initial-memory=67108864','-Wl,--max-memory=536870912','-Wl,-z,stack-size=8388608','-Wl,--allow-undefined-file='+str(HERE/'exception-imports.txt')]
 spent=prior.get('cumulative_wall_s',prior.get('wall_s',0)) if prior else 0
 attempt=1+(prior.get('attempt',1) if prior else 0) if prior else 1
 if attempt>4 or spent>=900:raise ValueError('frozen attempt/compiler budget exhausted')
 out={'budget_origin':budget,'attempt':attempt,'previous_runs':([*prior.get('previous_runs',[]),{key:value for key,value in prior.items() if key!='previous_runs'}] if prior else []),'scope':'actual full pinned headless Basalt estimator with explicit serial/offline scheduling; no phone/VIO qualification',
  'tool':tool,'protocol_sha256':sha(HERE/'protocol.md'),'prepared_sha256':sha(root/'prepared.json'),'compile_budget_s':900,'per_compile_s':150,'serial_compilers':1,
  'source_freeze':{str(path.relative_to(HERE)):sha(path) for path in sorted(HERE.rglob('*')) if path.is_file() and 'results' not in path.parts and '__pycache__' not in path.parts},
  'steps':[],'completed_estimator':False}
 start=time.monotonic()
 def step(name,command,cap):
  remaining=min(900-spent-(time.monotonic()-start),budget['deadline_epoch_s']-time.time())
  if remaining<=0:out['failure']='compiler-budget';return False
  result=run(list(map(str,command)),root/(f'attempt-{attempt}-'+name+'.log'),min(cap,remaining));result['stage']=name;out['steps'].append(result)
  if result['exit_code']!=0:out['failure']=name
  (root/'build.json').write_text(json.dumps(out,indent=2)+'\n')
  return result['exit_code']==0
 try:
  if not step('shim-native-build',['g++','-std=c++17','-O1',HERE/'shim-control.cpp','-o',root/'shim-control'],10):return 1
  for case,expected in [('normal',0),('overflow',-6),('underflow',-6)]:
   result=run([str(root/'shim-control'),*([case] if case!='normal' else [])],root/(f'attempt-{attempt}-shim-'+case+'.log'),3);result['expected_exit_code']=expected
   out.setdefault('shim_controls',{})[case]=result
   if result['exit_code']!=expected:out['failure']='shim-'+case;return 1
  if not step('exception-control-build',common+[HERE/'exception-control.cpp',*link,'-o',root/'exception-control.wasm'],20):return 1
  result=run(['node',str(HERE/'runtime.cjs'),str(root/'exception-control.wasm'),str(port)],root/(f'attempt-{attempt}-exception-control-run.log'),5)
  out['exception_control']=result
  if result['exit_code']==0 or 'unsupported-cxx-exception-path:' not in (root/(f'attempt-{attempt}-exception-control-run.log')).read_text():out['failure']='exception-control-not-fail-closed';return 1
  code={str(path.relative_to(HERE)):sha(path) for path in sorted(HERE.rglob('*')) if path.is_file() and path.suffix in ['.cpp','.h','.hpp']}
  identity_data={'common':common,'tool':tool,'dependencies':prepared['dependencies'],'source_commit':prepared['source_commit'],'headers_commit':prepared['headers_commit'],'header':sha(port/'include/basalt/vi_estimator/sqrt_keypoint_vio.h'),'common_header':sha(port/'common.h'),'code':code}
  compile_identity=hashlib.sha256(json.dumps(identity_data,sort_keys=True).encode()).hexdigest()
  cache_file=root/'unit-cache.json';unit_cache=json.loads(cache_file.read_text()) if cache_file.exists() else {}
  objects=[]
  sources=[port/'sqrt_keypoint_vio.cpp',*[port/Path(unit).name if (port/Path(unit).name).exists() else cache/'source/src'/unit for unit in UNITS[1:]],cache/'deps/fmt-extracted/fmt-11.1.4/src/format.cc',port/'estimate.cpp']
  # Amendment1 changes only the separately compiled QR .cpp. Prove cached0/1 inputs unchanged before migrating cache identity.
  old_path=root/'prepared-before-amendment-1.json'
  if prior and old_path.exists() and not (root/'cache-migration-1.json').exists():
   old=json.loads(old_path.read_text())
   if sha(old_path)!=prior['prepared_sha256']:raise ValueError('old preparation hash')
   for name,digest in prior['source_freeze'].items():
    if Path(name).suffix in ['.cpp','.h','.hpp'] and sha(HERE/name)!=digest:raise ValueError('old compilation header/source changed')
   for path,metadata in old['files'].items():
    if sha(path)!=metadata['patched_sha256']:raise ValueError('old prepared input changed')
   if old['dependencies']!=prepared['dependencies'] or old['source_units']!=prepared['source_units']:raise ValueError('old base source/dependency identity changed')
   old_identity=hashlib.sha256(json.dumps({'common':common,'prepared':old,'code':code},sort_keys=True).encode()).hexdigest()
   migration={}
   for i in [0,1]:
    key=str(i);saved=unit_cache.get(key);source=sources[i];target=root/f'unit-{i}.o'
    if not saved or saved['identity']!=hashlib.sha256((old_identity+sha(source)).encode()).hexdigest() or sha(target)!=saved['sha256']:raise ValueError('old object identity failed')
    updated={**saved,'identity':hashlib.sha256((compile_identity+sha(source)).encode()).hexdigest()}
    migration[key]={'prior':saved,'verified_new':updated,'unchanged_source_sha256':sha(source)};unit_cache[key]=updated
   cache_file.write_text(json.dumps(unit_cache,indent=2)+'\n');(root/'cache-migration-1.json').write_text(json.dumps(migration,indent=2)+'\n')
  for i,source in enumerate(sources):
   target=root/f'unit-{i}.o'
   key=str(i);identity=hashlib.sha256((compile_identity+sha(source)).encode()).hexdigest()
   saved=unit_cache.get(key)
   if saved and saved['identity']==identity and target.exists() and sha(target)==saved['sha256']:
    out.setdefault('reused_objects',[]).append({'index':i,**saved})
   else:
    if not step('compile-'+str(i),common+['-c',source,'-o',target],150):return 1
    unit_cache[key]={'identity':identity,'sha256':sha(target)};cache_file.write_text(json.dumps(unit_cache,indent=2)+'\n')
   objects.append(target)
  binary=root/'basalt-vio.wasm'
  if not step('link-estimator',common+objects+link+['-o',binary],90):return 1
  if binary.stat().st_size>64*1024*1024:out['failure']='module-size-cap';return 1
  if sum(path.stat().st_size for path in root.rglob('*') if path.is_file())>511*1024*1024:out['failure']='artifact-size-cap';return 1
  out['module']={'sha256':sha(binary),'bytes':binary.stat().st_size};out['completed_estimator']=True
  return 0
 finally:
  out['wall_s']=time.monotonic()-start
  out['cumulative_wall_s']=time.time()-budget['first_start_epoch_s']
  out['artifact_bytes']=sum(path.stat().st_size for path in root.rglob('*') if path.is_file())
  if out['artifact_bytes']>512*1024*1024:
   out['artifact_cap_exceeded']=True;out['completed_estimator']=False;out['failure']='artifact-size-cap'
   (root/'build.json').write_text(json.dumps(out,indent=2)+'\n');print(json.dumps(out));return 1
  (root/'build.json').write_text(json.dumps(out,indent=2)+'\n');print(json.dumps(out))
if __name__=='__main__':
 try:raise SystemExit(main())
 except Exception as error:
  import sys
  if '--external' in sys.argv:
   root=Path(sys.argv[sys.argv.index('--external')+1]);root.mkdir(parents=True,exist_ok=True)
   (root/'preflight-failure.json').write_text(json.dumps({'stage':'build-preflight-or-unexpected-exception','error':str(error),'qualification':False},indent=2)+'\n')
  raise
