"""Original MIT separately budgeted incremental full-estimator port stage."""
import argparse, hashlib, json, math, subprocess, time
from pathlib import Path
from build import run, verify_sdk
from prepare import HERE, UNITS, sha, verify

STAGE1_BUILD='c84483247befadf953777bff19ae65e8d12eece5dd88d9a45642d799a98f0b5a'
STAGE1_PREPARED='68d1a75116fd72047eb555c4645a751659cfadb9abefb2f5bc556208760f93d5'

def budget(root, prior, now=None):
 now=time.time() if now is None else now
 path=root/'stage2-budget-origin.json'
 if path.exists(): value=json.loads(path.read_text())
 elif prior is not None: raise ValueError('stage2 retry requires persisted original stage2 anchor')
 else:
  value={'stage':2,'budget_s':900,'first_start_epoch_s':now,'deadline_epoch_s':now+900,'stage1_budget_reset':False}
  path.write_text(json.dumps(value,indent=2)+'\n')
 start=value.get('first_start_epoch_s');end=value.get('deadline_epoch_s')
 if any(type(x) not in [int,float] or not math.isfinite(x) for x in [start,end]) or end-start!=900 or value.get('budget_s')!=900 or value.get('stage')!=2 or value.get('stage1_budget_reset') is not False:
  raise ValueError('invalid stage2 budget anchor')
 if not start<=now<end: raise ValueError('stage2 budget exhausted or host clock reversed')
 return value

def unit_identity(source, common_identity, extra=()):
 return hashlib.sha256((common_identity+sha(source)+(json.dumps(list(extra)) if extra else '')).encode()).hexdigest()

def cache_entry(index, source, common_identity, root, saved, extra=()):
 expected=unit_identity(source,common_identity,extra)
 target=root/f'unit-{index}.o'
 if not saved or saved.get('identity')!=expected or not target.is_file() or sha(target)!=saved.get('sha256'):
  raise ValueError('compiled object identity mismatch: '+str(index))
 return {'index':index,'source_sha256':sha(source),**saved}

def pending_result(path, prior):
 value={'stage':2,'phase':'pending-preflight','completed_estimator':False,
  'previous_runs':([*prior.get('previous_runs',[]),{key:value for key,value in prior.items() if key!='previous_runs'}] if prior else [])}
 path.write_text(json.dumps(value,indent=2)+'\n');return value

def main():
 parser=argparse.ArgumentParser();parser.add_argument('--cache',required=True);parser.add_argument('--external',required=True);parser.add_argument('--sdk',required=True);args=parser.parse_args()
 root=Path(args.external).resolve();cache=Path(args.cache).resolve();sdk=Path(args.sdk).resolve();port=root/'port'
 result_path=root/'build-stage2.json';prior=json.loads(result_path.read_text()) if result_path.exists() else None
 pending=pending_result(result_path,prior)
 anchor=budget(root,prior);start=time.monotonic();out={'stage':2,'budget_origin':anchor,'attempt':1+(prior.get('attempt',0) if prior else 0),'completed_estimator':False,'steps':[],
  'previous_runs':([*prior.get('previous_runs',[]),{key:value for key,value in prior.items() if key!='previous_runs'}] if prior else []),
  'scope':'actual full pinned Basalt estimator serial offline schedule, not live/phone qualification',
  'compatibility_amendment_sha256':sha(HERE/'amendment-stage2-1.md'),'stage_protocol_sha256':sha(HERE/'protocol-stage2.md'),'protocol_sha256':sha(HERE/'protocol.md'),'stage1_build_sha256':STAGE1_BUILD,
  'source_freeze':{str(path.relative_to(HERE)):sha(path) for path in sorted(HERE.rglob('*')) if path.is_file() and 'results' not in path.parts and '__pycache__' not in path.parts},
  'compile_budget_s':900,'per_compile_s':150,'serial_compilers':1}
 def write(): result_path.write_text(json.dumps(out,indent=2)+'\n')
 write()
 def step(name,command,cap):
  remaining=anchor['deadline_epoch_s']-time.time()
  if remaining<=0:out['failure']='stage2-budget';return False
  entry=run(list(map(str,command)),root/(f'stage2-attempt-{out["attempt"]}-'+name+'.log'),min(cap,remaining));entry['stage']=name;out['steps'].append(entry)
  if entry['exit_code']!=0:out['failure']=name
  write();return entry['exit_code']==0
 try:
  if out['attempt']>3:raise ValueError('stage2 attempt cap')
  if sha(root/'build.json')!=STAGE1_BUILD or sha(root/'prepared.json')!=STAGE1_PREPARED:raise ValueError('stage1 evidence changed')
  stage1=json.loads((root/'build.json').read_text());prepared=json.loads((root/'prepared.json').read_text())
  manifest_path=HERE/'results/manifest.json'
  if sha(manifest_path)!='d414e41705f0beebc2918f270acddae900f8dc582d5b4a2727e4ec05f55cb294':raise ValueError('stage1 manifest changed')
  manifest=json.loads(manifest_path.read_text());out['preserved_stage1_controls']={}
  for name in ['shim-control','exception-control.wasm']:
   saved=manifest['external_artifacts'][name]
   if sha(root/name)!=saved['sha256']:raise ValueError('stage1 compiled control changed')
   out['preserved_stage1_controls'][name]={**saved,'rerun_in_stage2':False}
  if stage1['completed_estimator'] or stage1['failure']!='compile-6':raise ValueError('unexpected stage1 outcome')
  if verify(cache)!=prepared['dependencies']:raise ValueError('dependencies changed')
  tool=verify_sdk(sdk);out['tool']=tool
  if tool!=stage1['tool']:raise ValueError('compiler/toolchain changed')
  for path,metadata in prepared['files'].items():
   if sha(path)!=metadata['patched_sha256']:raise ValueError('patched source changed')
  if sha(port/'common.h')!=prepared['common_header_sha256']:raise ValueError('common header changed')
  if sha(HERE/'synchronous-observer.patch')!=prepared['patch_sha256']:raise ValueError('patch changed')
  for unit,digest in prepared['source_units'].items():
   if sha(cache/'source/src'/unit)!=digest:raise ValueError('source unit changed')
  failed=next(step for step in stage1['steps'] if step['stage']=='compile-6')
  command=failed['command'];common=command[:command.index('-c')]
  if common[0]!=str(sdk/'bin/clang++') or common[-2:]!=['-I',str(cache/'deps/fmt-extracted/fmt-11.1.4/include')]:raise ValueError('compiler/include path identity changed')
  code={str(path.relative_to(HERE)):sha(path) for path in sorted(HERE.rglob('*')) if path.is_file() and path.suffix in ['.cpp','.h','.hpp']}
  for name,digest in stage1['source_freeze'].items():
   if Path(name).suffix in ['.cpp','.h','.hpp'] and sha(HERE/name)!=digest:raise ValueError('source/header/shim changed')
  identity={'common':common,'tool':tool,'dependencies':prepared['dependencies'],'source_commit':prepared['source_commit'],'headers_commit':prepared['headers_commit'],
   'header':sha(port/'include/basalt/vi_estimator/sqrt_keypoint_vio.h'),'common_header':sha(port/'common.h'),'code':code}
  common_identity=hashlib.sha256(json.dumps(identity,sort_keys=True).encode()).hexdigest();out['compile_identity']=common_identity
  sources=[port/'sqrt_keypoint_vio.cpp',*[port/Path(unit).name if (port/Path(unit).name).exists() else cache/'source/src'/unit for unit in UNITS[1:]],cache/'deps/fmt-extracted/fmt-11.1.4/src/format.cc',port/'estimate.cpp']
  original_cache=json.loads((root/'unit-cache.json').read_text())
  if set(original_cache)!=set(map(str,range(6))):raise ValueError('must reuse exactly6 stage1 objects')
  out['stage1_verified_objects']=[cache_entry(i,sources[i],common_identity,root,original_cache[str(i)]) for i in range(6)]
  shadow_path=root/'unit-cache-stage2.json';shadow=json.loads(shadow_path.read_text()) if shadow_path.exists() else dict(original_cache)
  if any(shadow.get(str(i))!=original_cache[str(i)] for i in range(6)):raise ValueError('stage1 reused object changed')
  extra=['-fignore-exceptions']
  out['driver_only_extra_flags']=extra;out['catch_control_sha256']=sha(HERE/'catch-control.cc')
  old_driver=shadow.get('15')
  if old_driver and old_driver['identity']==unit_identity(sources[15],common_identity):
   cache_entry(15,sources[15],common_identity,root,old_driver)
   import shutil
   backup=root/'unit-15-before-stage2-amendment-1.o'
   if backup.exists() and sha(backup)!=old_driver['sha256']:raise ValueError('original driver object backup changed')
   if not backup.exists():shutil.copyfile(root/'unit-15.o',backup)
   out['retired_original_driver_object']={**old_driver,'preserved_as':str(backup)}
   del shadow['15'];shadow_path.write_text(json.dumps(shadow,indent=2)+'\n')
  link=['-Wl,--initial-memory=67108864','-Wl,--max-memory=536870912','-Wl,-z,stack-size=8388608','-Wl,--allow-undefined-file='+str(HERE/'exception-imports.txt')]
  for control,flags,expected in [('normal',[],0),('throw',['-DWALKTHU_THROW_CONTROL'],1)]:
   module=root/('catch-control-'+control+'.wasm')
   if not step('catch-control-'+control+'-build',common+extra+flags+[HERE/'catch-control.cc',*link,'-o',module],20):return 1
   remaining=anchor['deadline_epoch_s']-time.time()
   if remaining<=0:out['failure']='stage2-budget';return 1
   log=root/(f'stage2-attempt-{out["attempt"]}-catch-control-'+control+'-run.log')
   result=run(['node',str(HERE/'runtime.cjs'),str(module),str(port)],log,min(5,remaining));result['expected_exit_code']=expected
   out.setdefault('catch_controls',{})[control]=result
   if result['exit_code']!=expected or (control=='throw' and 'unsupported-cxx-exception-path:' not in log.read_text()):out['failure']='catch-control-'+control;return 1
  objects=[]
  for i,source in enumerate(sources):
   target=root/f'unit-{i}.o';saved=shadow.get(str(i))
   flags=extra if i==15 else []
   if saved:out.setdefault('reused_objects',[]).append(cache_entry(i,source,common_identity,root,saved,flags))
   else:
    if not step('compile-'+str(i),common+flags+['-c',source,'-o',target],150):return 1
    shadow[str(i)]={'identity':unit_identity(source,common_identity,flags),'sha256':sha(target)}
    shadow_path.write_text(json.dumps(shadow,indent=2)+'\n')
   objects.append(target)
  link=['-Wl,--initial-memory=67108864','-Wl,--max-memory=536870912','-Wl,-z,stack-size=8388608','-Wl,--allow-undefined-file='+str(HERE/'exception-imports.txt')]
  module=root/'basalt-vio.wasm'
  if not step('link-estimator',common+objects+link+['-o',module],90):return 1
  if module.stat().st_size>64*1024*1024:out['failure']='module-size-cap';return 1
  out['module']={'sha256':sha(module),'bytes':module.stat().st_size}
  import shutil
  negative=root/'malformed-stage2';negative.mkdir(exist_ok=True)
  event=negative/'events.jsonl';event.write_text('{authored-invalid-json\n')
  shutil.copyfile(cache/'source/data/tumvi_512_ds_calib.json',negative/'calibration.json')
  shutil.copyfile(cache/'source/data/tumvi_512_config.json',negative/'config.json')
  (negative/'output.jsonl').unlink(missing_ok=True)
  remaining=anchor['deadline_epoch_s']-time.time()
  if remaining<=0:out['failure']='stage2-budget';return 1
  log=root/(f'stage2-attempt-{out["attempt"]}-malformed-run.log')
  result=run(['node',str(HERE/'runtime.cjs'),str(module),str(negative),'/run/events.jsonl','/run/calibration.json','/run/config.json','/run/output.jsonl'],log,min(5,remaining))
  result.update(input_sha256=sha(event),input_bytes=event.stat().st_size,expected='nonzero rejection, no numerical fallback')
  out['malformed_driver_control']=result
  if result['timed_out'] or result['exit_code']!=1 or 'unsupported-cxx-exception-path:' not in log.read_text():out['failure']='malformed-driver-rejection-unproven';return 1
  out['completed_estimator']=True
  return 0
 except Exception as error:
  out['failure']=out.get('failure','preflight-or-unexpected-exception');out['error']=str(error);raise
 finally:
  out['wall_s']=time.monotonic()-start;out['cumulative_stage2_wall_s']=time.time()-anchor['first_start_epoch_s']
  out['source_unchanged']=all(sha(HERE/name)==digest for name,digest in out['source_freeze'].items())
  out['artifact_bytes']=sum(path.stat().st_size for path in root.rglob('*') if path.is_file())
  if out['artifact_bytes']>512*1024*1024 or not out['source_unchanged']:
   out['completed_estimator']=False;out['failure']='artifact-cap-or-source-changed';write();return 1
  write();print(json.dumps(out))
if __name__=='__main__':raise SystemExit(main())
