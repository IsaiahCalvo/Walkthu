"""Original MIT separately bounded WASM completion; the failed first stage is immutable."""
import argparse,hashlib,json,math,os,shlex,subprocess,time
from pathlib import Path
from prepare import HERE,BASE,batch,sha
from build import run,reuse_snapshot,matching
STAGE1_BUILD='346a407103bcf89c30372f61169bebc649a6f3095a07a6a725166defb00d6d45'
STAGE1_EXECUTION='4a5b2552b06b4d0692b829632231ab27dac628197e72c24cc2e694a8db3ec606'
STAGE1_MANIFEST='c125791304f3604e8d61f7323b0fe277139b8e51dd2fc62fc97565ff6b7aae5e'

def stage2_anchor(root,prior,now=None):
 now=time.time() if now is None else now;path=root/'budget-origin-stage2.json'
 if path.exists():data=json.loads(path.read_text())
 elif prior is not None:raise ValueError('stage2 retry missing persisted original anchor')
 else:
  data={'stage':'separately-authorized-stage2','first_start_epoch_s':now,'deadline_epoch_s':now+900,'budget_s':900};path.write_text(json.dumps(data,indent=2)+'\n')
 start=data.get('first_start_epoch_s');end=data.get('deadline_epoch_s')
 if any(type(x) not in [int,float] or not math.isfinite(x) for x in [start,end]) or data.get('budget_s')!=900 or end-start!=900 or not start<=now<end:raise ValueError('stage2 budget exhausted/invalid')
 return data

def snapshot():
 return {str(p.relative_to(HERE)):sha(p) for p in sorted(HERE.rglob('*')) if p.is_file() and 'results' not in p.parts and '__pycache__' not in p.parts}

def old_snapshot_unchanged(receipt):
 # These files are not compiled into retained binaries. Every historical byte
 # remains available under history, while numerical/ABI inputs stay exact.
 changes={}
 for name,digest in receipt['source_freeze'].items():
  path=HERE/name
  if sha(path)==digest:continue
  if name not in {'build.py','replay.py','test_lifecycle.py','THIRD-PARTY-NOTICES.md'}:raise ValueError('compiled first-stage input changed: '+name)
  history=[p for p in (HERE/'history').glob('*') if p.is_file() and sha(p)==digest]
  if not history:raise ValueError('amended historical tooling/notice bytes missing: '+name)
  changes[name]={'original_sha256':digest,'current_sha256':sha(path),'preserved_original':str(history[0].relative_to(HERE)),'scope':'uncompiled tooling/test/notice only'}
 return changes

def pin_include_shim(common,source_freeze):
 roots=[]
 for index,flag in enumerate(common):
  candidate=common[index+1] if flag=='-I' else flag[2:] if flag.startswith('-I') else None
  if candidate and Path(candidate).name=='shim':roots.append(Path(candidate))
 if len(roots)!=1:raise ValueError('exactly one pinned actual shim include root required')
 root=roots[0];expected={name.removeprefix('shim/'):digest for name,digest in source_freeze.items() if name.startswith('shim/')}
 actual={str(path.relative_to(root)):sha(path) for path in root.rglob('*') if path.is_file()}
 if not expected or actual!=expected:raise ValueError('actual compiler shim include bytes/set changed')
 return {str(root/name):digest for name,digest in expected.items()}

def main():
 parser=argparse.ArgumentParser();parser.add_argument('--cache',required=True);parser.add_argument('--external',required=True);parser.add_argument('--batch-external',required=True);parser.add_argument('--sdk',required=True);cli=parser.parse_args()
 cache=Path(cli.cache).resolve();root=Path(cli.external).resolve();previous=Path(cli.batch_external).resolve();sdk=Path(cli.sdk).resolve();result=root/'build-stage2.json'
 prior=json.loads(result.read_text()) if result.exists() else None
 history=[*prior.get('previous_runs',[]),{k:v for k,v in prior.items() if k!='previous_runs'}] if prior else []
 out={'stage':'separate-stage2','completed':False,'phase':'pending-preflight','previous_runs':history,'attempt':1+(prior.get('attempt',0) if prior else 0),'steps':[],'source_freeze':snapshot(),'protocol_sha256':sha(HERE/'protocol.md'),'stage2_protocol_sha256':sha(HERE/'protocol-stage2.md')}
 def save():result.write_text(json.dumps(out,indent=2)+'\n')
 save();start=time.monotonic();budget=None
 def step(name,command,cap):
  remaining=budget['deadline_epoch_s']-time.time()
  if remaining<=0:out['failure']='stage2-budget';return False
  entry=run(list(map(str,command)),root/(f'stage2-attempt-{out["attempt"]}-'+name+'.log'),min(cap,remaining));entry['stage']=name;out['steps'].append(entry);save()
  if entry['exit_code']!=0:out['failure']=name;return False
  return True
 try:
  budget=stage2_anchor(root,prior);out['budget']=budget
  if out['attempt']>3:raise ValueError('stage2 attempt cap')
  original=root/'build.json';native=root/'execution-native.json';manifest=HERE/'results/stage1/publication-manifest.json'
  if sha(original)!=STAGE1_BUILD or sha(native)!=STAGE1_EXECUTION or sha(manifest)!=STAGE1_MANIFEST:raise ValueError('immutable first-stage receipts changed')
  first=json.loads(original.read_text());execution=json.loads(native.read_text())
  if first.get('completed') or first.get('failure')!='wasm-estimator' or not first.get('source_unchanged'):raise ValueError('unexpected first-stage status')
  if not execution.get('selected_phase_passed') or execution.get('selected_targets')!=['native'] or execution.get('passed') or not execution.get('source_unchanged'):raise ValueError('passed native-only phase required')
  out['stage1_build_sha256']=sha(original);out['stage1_native_execution_sha256']=sha(native);out['post_stage1_amendments']=old_snapshot_unchanged(first)
  out['reused_source_freeze']=reuse_snapshot(previous);out['external_input_freeze']={str(original):STAGE1_BUILD,str(native):STAGE1_EXECUTION,str(manifest):STAGE1_MANIFEST}
  published_inventory=json.loads(manifest.read_text())['files']
  prepared_path=root/'prepared.json'
  if sha(prepared_path)!=published_inventory['experiments/basalt-vio-incremental/results/stage1/prepared.json']['sha256']:raise ValueError('immutable prepared receipt changed')
  out['external_input_freeze'][str(prepared_path)]=sha(prepared_path)
  prepared=json.loads(prepared_path.read_text())
  if batch.verify(cache)!=prepared['dependencies']:raise ValueError('source/dependencies changed')
  for name,entry in prepared['files'].items():
   if sha(name)!=entry['patched_sha256']:raise ValueError('prepared incremental source changed')
   out['external_input_freeze'][name]=entry['patched_sha256']
  if sha(HERE/'incremental.patch')!=prepared['patch_sha256']:raise ValueError('incremental patch changed')
  inventory=json.loads(manifest.read_text())['files'];summary_path=HERE/'results/stage1/stage-summary.json'
  if sha(summary_path)!=inventory['experiments/basalt-vio-incremental/results/stage1/stage-summary.json']['sha256']:raise ValueError('native object summary changed')
  out['external_input_freeze'][str(summary_path)]=sha(summary_path)
  native_summary=json.loads(summary_path.read_text())['native_objects_measured_after_completion']
  out['binaries']={};out['compiled_objects']={};out['native_completed_steps']=[entry for entry in first['steps'] if entry['stage'].startswith('native-') and '-dependency-' not in entry['stage']]
  for name,entry in native_summary.items():
   path=root/name
   if sha(path)!=entry['sha256'] or path.stat().st_size!=entry['bytes']:raise ValueError('retained native object/binary changed: '+name)
   out['external_input_freeze'][str(path)]=entry['sha256']
   if name in ['native-driver','native-controls']:out['binaries'][name]=entry
   else:out['compiled_objects'][name]={'path':str(path),**entry,'measured_after_stage1_completion':True}
  compiler=next(entry for entry in first['steps'] if entry['stage']=='native-estimator')['command'][0]
  if sha(compiler)!=first['native_compiler']['sha256']:raise ValueError('native compiler identity changed')
  out['external_input_freeze'][compiler]=first['native_compiler']['sha256']
  out['native_compiler']=first['native_compiler'];out['native_libraries']=first['native_libraries']
  for name,entry in first['native_libraries'].items():
   if sha(name)!=entry['sha256']:raise ValueError('native link library changed')
   out['external_input_freeze'][name]=entry['sha256']
  original_archive=cache/'authored-build/backend/libbasalt_headless_subset.a'
  if sha(original_archive)!=first['native_archive_input']['sha256']:raise ValueError('original native archive changed')
  out['external_input_freeze'][str(original_archive)]=first['native_archive_input']['sha256']
  current_archive=root/'native-unaffected.a';members=subprocess.check_output(['ar','t',str(current_archive)],text=True).splitlines()
  if set(members)!=set(first['native_unaffected_objects']) or len(members)!=13 or any(name in members for name in ['sqrt_keypoint_vio.cpp.o','vio_estimator.cpp.o']):raise ValueError('native unaffected archive membership')
  for name,digest in first['native_unaffected_objects'].items():
   if hashlib.sha256(subprocess.check_output(['ar','p',str(current_archive),name])).hexdigest()!=digest:raise ValueError('native unaffected member changed')
  out['native_unaffected_objects']=first['native_unaffected_objects'];out['native_archive_input']=first['native_archive_input']
  out['unaffected_dependency_evidence']=first['unaffected_dependency_evidence']
  if len(out['unaffected_dependency_evidence'])!=26:raise ValueError('ABI denominator')
  for entry in out['unaffected_dependency_evidence']:
   i=entry['index'];target=entry['target'];unit=batch.UNITS[i]
   source=(previous/'port'/Path(unit).name) if target=='wasm' and (previous/'port'/Path(unit).name).exists() else cache/'source/src'/unit
   depfile=root/(target+'-dependency-'+str(i)+'.d')
   if sha(source)!=entry['source_sha256'] or sha(depfile)!=entry['depfile_sha256']:raise ValueError('source/ABI proof changed')
   paths=shlex.split(depfile.read_text().replace('\\\n',' ').split(':',1)[1])
   if any(Path(name).name=='sqrt_keypoint_vio.h' for name in paths):raise ValueError('cached math sees changed derived header')
  from build import b
  original_wasm=json.loads((previous/'build-stage2.json').read_text());out['tool']=b.verify_sdk(sdk)
  if out['tool']!=original_wasm['tool']:raise ValueError('SDK/compiler identity changed')
  wasm_cache=json.loads((previous/'unit-cache-stage2.json').read_text());objects=[]
  for i in range(1,15):
   obj=previous/f'unit-{i}.o';entry=wasm_cache[str(i)]
   source=(previous/'port'/Path(batch.UNITS[i]).name) if i<len(batch.UNITS) and (previous/'port'/Path(batch.UNITS[i]).name).exists() else (cache/'source/src'/batch.UNITS[i] if i<len(batch.UNITS) else cache/'deps/fmt-extracted/fmt-11.1.4/src/format.cc')
   identity=hashlib.sha256((original_wasm['compile_identity']+sha(source)).encode()).hexdigest()
   if sha(obj)!=entry['sha256'] or identity!=entry['identity'] or entry!=first['wasm_unaffected_objects'][str(i)]:raise ValueError('unchanged WASM unit identity')
   objects.append(obj);out['external_input_freeze'][str(obj)]=entry['sha256'];out['external_input_freeze'][str(source)]=sha(source)
  out['wasm_unaffected_objects']=first['wasm_unaffected_objects']
  failed=next(entry for entry in first['steps'] if entry['stage']=='wasm-estimator');common=failed['command'][:failed['command'].index('-c')]
  out['actual_compiler_shim_freeze']=pin_include_shim(common,original_wasm['source_freeze']);out['external_input_freeze'].update(out['actual_compiler_shim_freeze'])
  if common.count('-fignore-exceptions')!=1 or Path(common[0]).resolve()!=(sdk/'bin/clang++').resolve():raise ValueError('new-unit compiler/exception flags')
  source=root/'port/sqrt_keypoint_vio.cpp';plain=[flag for flag in common if flag!='-fignore-exceptions']
  flags=['-Wl,--initial-memory=67108864','-Wl,--max-memory=536870912','-Wl,-z,stack-size=8388608','-Wl,--allow-undefined-file='+str(BASE/'exception-imports.txt')]
  out['new_wasm_only_extra_flags']=['-fignore-exceptions'];out['phase']='running';save()
  if any((root/name).exists() for name in ['wasm-estimator.o']):raise ValueError('unexpected incomplete first-stage object must not be reused')
  estimator=root/'stage2-wasm-estimator.o'
  jobs=[('wasm-estimator',common+['-c',source,'-o',estimator],450,estimator)]
  for name in ['driver','controls']:
   obj=root/('stage2-wasm-'+name+'.o');binary=root/('wasm-'+name+'.wasm')
   jobs.extend([('wasm-'+name,common+['-c',HERE/(name+'.cpp'),'-o',obj],180,obj),('wasm-'+name+'-link',plain+[estimator,obj,*objects,*flags,'-o',binary],90,binary)])
  jobs.append(('wasm-throw',common+['-DWALKTHU_THROW_CONTROL',BASE/'catch-control.cc',*flags,'-o',root/'wasm-throw.wasm'],20,root/'wasm-throw.wasm'))
  for name,command,cap,artifact in jobs:
   identity=hashlib.sha256(json.dumps({'command':list(map(str,command)),'own_source_freeze':out['source_freeze'],'reused_source_freeze':out['reused_source_freeze'],'tool':out['tool']},sort_keys=True).encode()).hexdigest()
   cached=prior.get('successful_jobs',{}).get(name) if prior else None
   if cached and cached['identity']==identity and artifact.exists() and sha(artifact)==cached['sha256']:
    out.setdefault('successful_jobs',{})[name]=cached
   else:
    artifact.unlink(missing_ok=True)
    if not step(name,command,cap):return 1
    out.setdefault('successful_jobs',{})[name]={'identity':identity,'sha256':sha(artifact),'bytes':artifact.stat().st_size,'path':str(artifact),'command':list(map(str,command))};save()
   info=out['successful_jobs'][name]
   if artifact.suffix=='.o':out['compiled_objects'][artifact.name.removeprefix('stage2-')]=info
   else:
    if artifact.stat().st_size>64*1024*1024:raise ValueError('module size cap')
    out['binaries'][artifact.name.removesuffix('.wasm')]=info
  out['completed']=True;out['phase']='completed';return 0
 except Exception as error:out.update(completed=False,phase='failed',error=str(error));raise
 finally:
  out['wall_s']=time.monotonic()-start
  if budget:out['cumulative_wall_s']=time.time()-budget['first_start_epoch_s']
  out['source_unchanged']=matching({str(HERE/name):digest for name,digest in out['source_freeze'].items()}) and matching(out.get('reused_source_freeze',{})) and matching(out.get('external_input_freeze',{}))
  out['artifact_bytes']=sum(p.stat().st_size for p in root.rglob('*') if p.is_file())
  invalid=not out['source_unchanged'] or out['artifact_bytes']>512*1024*1024
  if invalid:out.update(completed=False,phase='failed',failure='source-or-artifact-cap')
  if not out['completed']:out['phase']='failed'
  save();print(json.dumps(out))
  if invalid:return 1
if __name__=='__main__':raise SystemExit(main())
