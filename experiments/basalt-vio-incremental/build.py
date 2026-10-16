"""Original MIT bounded native-first / WASM incremental kernel build, no downloads."""
import argparse,hashlib,importlib.util,json,os,shlex,subprocess,time,math
from pathlib import Path
from prepare import HERE,BASE,batch,sha
spec=importlib.util.spec_from_file_location('batch_build',BASE/'build.py');b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)
run=b.run

def anchor(root,prior,now=None):
 now=time.time() if now is None else now;path=root/'budget-origin.json'
 if path.exists():data=json.loads(path.read_text())
 elif prior is not None:raise ValueError('retry missing persisted original budget')
 else:
  data={'first_start_epoch_s':now,'deadline_epoch_s':now+900,'budget_s':900};path.write_text(json.dumps(data,indent=2)+'\n')
 start=data.get('first_start_epoch_s');end=data.get('deadline_epoch_s')
 if any(type(x) not in [int,float] or not math.isfinite(x) for x in [start,end]) or data.get('budget_s')!=900 or end-start!=900 or not start<=now<end:raise ValueError('incremental budget exhausted/invalid')
 return data

def reuse_snapshot(previous):
 path=previous/'build-stage2.json'
 if sha(path)!='512b1dd54598607040a218ad06c4395a20b11972ba05469348fd233dcd679f48':raise ValueError('immutable WASM baseline receipt changed')
 baseline=json.loads(path.read_text());files={}
 for name,digest in baseline['source_freeze'].items():
  actual=BASE/name
  if sha(actual)!=digest:raise ValueError('imported/compiled baseline source changed: '+name)
  files[str(actual)]=digest
 prepared_path=previous/'prepared.json'
 if sha(prepared_path)!='68d1a75116fd72047eb555c4645a751659cfadb9abefb2f5bc556208760f93d5':raise ValueError('baseline preparation changed')
 prepared=json.loads(prepared_path.read_text())
 for name,metadata in prepared['files'].items():
  if sha(name)!=metadata['patched_sha256']:raise ValueError('baseline external prepared source changed')
  files[name]=metadata['patched_sha256']
 common=BASE.parent/'basalt-runtime/authored/common.h'
 if sha(common)!=prepared['common_header_sha256']:raise ValueError('imported common header changed')
 files[str(common)]=sha(common)
 return files

def matching(files):
 try:return all(sha(name)==digest for name,digest in files.items())
 except OSError:return False

def main():
 parser=argparse.ArgumentParser();parser.add_argument('--cache',required=True);parser.add_argument('--external',required=True);parser.add_argument('--batch-external',required=True);parser.add_argument('--sdk',required=True);args=parser.parse_args()
 cache=Path(args.cache).resolve();root=Path(args.external).resolve();previous=Path(args.batch_external).resolve();sdk=Path(args.sdk).resolve();port=root/'port'
 result=root/'build.json';prior=json.loads(result.read_text()) if result.exists() else None
 history=[*prior.get('previous_runs',[]),{k:v for k,v in prior.items() if k!='previous_runs'}] if prior else []
 result.write_text(json.dumps({'completed':False,'phase':'pending-preflight','previous_runs':history},indent=2)+'\n')
 try:budget=anchor(root,prior)
 except Exception as error:
  result.write_text(json.dumps({'completed':False,'phase':'failed-budget-preflight','error':str(error),'previous_runs':history},indent=2)+'\n');raise
 start=time.monotonic()
 out={'completed':False,'previous_runs':history,'attempt':1+(prior.get('attempt',0) if prior else 0),'budget':budget,'steps':[],
  'protocol_sha256':sha(HERE/'protocol.md'),'source_freeze':{str(p.relative_to(HERE)):sha(p) for p in sorted(HERE.rglob('*')) if p.is_file() and 'results' not in p.parts and '__pycache__' not in p.parts}}
 def write():result.write_text(json.dumps(out,indent=2)+'\n')
 def step(stage,command,cap=180):
  left=budget['deadline_epoch_s']-time.time()
  if left<=0:out['failure']='budget';return False
  info=b.run(list(map(str,command)),root/(f'attempt-{out["attempt"]}-'+stage+'.log'),min(left,cap));info['stage']=stage;out['steps'].append(info);write()
  if info['exit_code']!=0:out['failure']=stage;return False
  return True
 try:
  if out['attempt']>3:raise ValueError('attempt cap')
  out['reused_source_freeze']=reuse_snapshot(previous)
  prepared=json.loads((root/'prepared.json').read_text())
  if batch.verify(cache)!=prepared['dependencies']:raise ValueError('dependencies changed')
  for path,meta in prepared['files'].items():
   if sha(path)!=meta['patched_sha256']:raise ValueError('prepared source changed')
  if sha(HERE/'incremental.patch')!=prepared['patch_sha256']:raise ValueError('patch changed')
  source=port/'sqrt_keypoint_vio.cpp';derived=(port/'include/basalt/vi_estimator/sqrt_keypoint_vio.h').resolve()
  native_root=cache/'authored-build';commands=json.loads((native_root/'compile_commands.json').read_text())
  expected=json.loads((BASE.parent/'basalt-runtime/authored/results/compiled-commands.json').read_text())
  if sha(native_root/'compile_commands.json')!=expected['compile_commands_sha256']:raise ValueError('native commands changed')
  original_archive=native_root/'backend/libbasalt_headless_subset.a'
  if sha(original_archive)!='5ff6f9a77d93598cbf8e8ca6301dc4f888217ae204e78a683caf8223ba3a08c6':raise ValueError('native archive changed')
  out['native_archive_input']={'sha256':sha(original_archive),'bytes':original_archive.stat().st_size}
  native_freeze_path=BASE.parent/'basalt-public-replay/runtime-freeze.json'
  if sha(native_freeze_path)!='4decd2de006b6567a13405f471bae49df5af7d985b0d74e820194a8ef15c0501':raise ValueError('original native library freeze changed/missing')
  native_freeze=json.loads(native_freeze_path.read_text())['files_sha256']
  out['native_libraries']={}
  for name in ['fmt/libfmt.a','gnu_14.2_cxx17_64_release/libtbb.so.12']:
   file=native_root/name;expected_digest=native_freeze[str(file)]
   if sha(file)!=expected_digest:raise ValueError('native library changed')
   out['native_libraries'][str(file)]={'sha256':sha(file),'bytes':file.stat().st_size}

  raw_command=next(x['command'] for x in commands if x['file'].endswith('authored-instrumented/sqrt_keypoint_vio.cpp'))
  split=shlex.split(raw_command);native_common=split[:split.index('-o')]
  native_common=[native_common[0],'-I'+str(port/'include'),'-I'+str(BASE.parent/'basalt-runtime/authored'),*native_common[1:]]
  out['native_compiler']={'sha256':sha(native_common[0]),'version':subprocess.check_output([native_common[0],'--version'],text=True).splitlines()[0]}
  if out['native_compiler']['version']!=expected['versions']['compiler']:raise ValueError('native compiler version changed')
  original_wasm=json.loads((previous/'build-stage2.json').read_text());wasm_cache=json.loads((previous/'unit-cache-stage2.json').read_text())
  if sha(previous/'build-stage2.json')!='512b1dd54598607040a218ad06c4395a20b11972ba05469348fd233dcd679f48':raise ValueError('WASM batch baseline changed')
  tool=b.verify_sdk(sdk)
  if tool!=original_wasm['tool']:raise ValueError('WASM SDK changed')
  original_steps=original_wasm['previous_runs'][0]['steps']
  old_command=next(s['command'] for s in original_steps if s['stage']=='compile-6');wasm_common=old_command[:old_command.index('-c')]
  wasm_new=[*wasm_common[:1],'-I',str(port/'include'),'-I',str(BASE.parent/'basalt-runtime/authored'),*wasm_common[1:]]
  # Prove none of the reused units sees the changed derived layout, in BOTH
  # actual compilation environments. The factory unit is deliberately excluded.
  reusable_native=bool(prior and prior.get('source_unchanged') and all(name in prior.get('binaries',{}) for name in ['native-driver','native-controls']))
  if reusable_native:
   for name,digest in prior['source_freeze'].items():
    if name not in ['build.py','replay.py','test_lifecycle.py'] and sha(HERE/name)!=digest:raise ValueError('native compiled inputs changed before resume')
   for name in ['native-driver','native-controls']:
    if sha(root/name)!=prior['binaries'][name]['sha256']:raise ValueError('completed native binary changed')
   out['binaries']={name:prior['binaries'][name] for name in ['native-driver','native-controls']}
   out['reused_native_binaries']=out['binaries'].copy()
   out['native_post_stop_object_hashes']={name:sha(root/name) for name in ['native-estimator.o','native-driver.o','native-controls.o']}
  dependency_evidence=[]
  for target,common in [('native',native_common),('wasm',wasm_new)]:
   for i,unit in enumerate(batch.UNITS[1:],1):
    old_source=(previous/'port'/Path(unit).name) if target=='wasm' and (previous/'port'/Path(unit).name).exists() else cache/'source/src'/unit
    depfile=root/(target+'-dependency-'+str(i)+'.d')
    old_dependency=next((entry for entry in prior.get('unaffected_dependency_evidence',[]) if entry['target']==target and entry['index']==i),None) if reusable_native else None
    if old_dependency:
     if sha(old_source)!=old_dependency['source_sha256'] or sha(depfile)!=old_dependency['depfile_sha256']:raise ValueError('prior ABI dependency evidence changed')
    elif not step(target+'-dependency-'+str(i),common+['-M','-MF',depfile,'-MT','unit',old_source],15):return 1
    text=depfile.read_text().replace('\\\n',' ');paths=shlex.split(text.split(':',1)[1])
    if any(Path(path).name=='sqrt_keypoint_vio.h' for path in paths):raise ValueError('cached unit sees changed derived layout')
    dependency_evidence.append({'target':target,'index':i,'source_sha256':sha(old_source),'depfile_sha256':sha(depfile),'dependencies':len(paths),'derived_header_present':False})
  out['unaffected_dependency_evidence']=dependency_evidence
  # Strip only the old estimator object from a COPY of the pinned native archive.
  import shutil
  archive=root/'native-unaffected.a';shutil.copyfile(original_archive,archive)
  members=subprocess.check_output(['ar','t',str(archive)],text=True).splitlines()
  selected=[name for name in members if name=='sqrt_keypoint_vio.cpp.o']
  if len(selected)!=1 or any(name=='vio_estimator.cpp.o' for name in members):raise ValueError('native archive membership/factory')
  subprocess.check_call(['ar','d',str(archive),selected[0]])
  after=subprocess.check_output(['ar','t',str(archive)],text=True).splitlines()
  if after!=[name for name in members if name!=selected[0]]:raise ValueError('native unaffected archive membership')
  evidence={}
  for name in after:
   before=subprocess.check_output(['ar','p',str(original_archive),name]);now=subprocess.check_output(['ar','p',str(archive),name])
   if before!=now:raise ValueError('unaffected native object changed')
   evidence[name]=hashlib.sha256(now).hexdigest()
  out['native_unaffected_objects']=evidence
  wasm_objects=[]
  for i in range(1,15):
   obj=previous/f'unit-{i}.o';saved=wasm_cache[str(i)]
   old_source=(previous/'port'/Path(batch.UNITS[i]).name) if i<len(batch.UNITS) and (previous/'port'/Path(batch.UNITS[i]).name).exists() else (cache/'source/src'/batch.UNITS[i] if i<len(batch.UNITS) else cache/'deps/fmt-extracted/fmt-11.1.4/src/format.cc')
   identity=hashlib.sha256((original_wasm['compile_identity']+sha(old_source)).encode()).hexdigest()
   if saved['identity']!=identity or sha(obj)!=saved['sha256']:raise ValueError('unaffected WASM object identity')
   wasm_objects.append(obj)
  out['wasm_unaffected_objects']={str(i):wasm_cache[str(i)] for i in range(1,15)}
  native_libs=[archive,native_root/'fmt/libfmt.a',native_root/'gnu_14.2_cxx17_64_release/libtbb.so.12.14','-Wl,-rpath,'+str(native_root/'gnu_14.2_cxx17_64_release')]
  wasm_flags=['-Wl,--initial-memory=67108864','-Wl,--max-memory=536870912','-Wl,-z,stack-size=8388608','-Wl,--allow-undefined-file='+str(BASE/'exception-imports.txt')]
  out['new_wasm_only_extra_flags']=['-fignore-exceptions']
  for target,common,libs,flags in [('native',native_common,native_libs,[]),('wasm',wasm_new,wasm_objects,wasm_flags)]:
   if target=='native' and reusable_native:continue
   estimator=root/(target+'-estimator.o')
   extra=['-fignore-exceptions'] if target=='wasm' else []
   if not step(target+'-estimator',common+extra+['-c',source,'-o',estimator],300 if target=='wasm' else 180):return 1
   for name in ['driver','controls']:
    obj=root/(target+'-'+name+'.o');extra=['-fignore-exceptions'] if target=='wasm' else []
    if not step(target+'-'+name,common+extra+['-c',HERE/(name+'.cpp'),'-o',obj]):return 1
    binary=root/(target+'-'+name+('.wasm' if target=='wasm' else ''))
    if not step(target+'-'+name+'-link',common+[estimator,obj,*libs,*flags,'-o',binary],90):return 1
    out.setdefault('binaries',{})[target+'-'+name]={'sha256':sha(binary),'bytes':binary.stat().st_size}
    if binary.stat().st_size>64*1024*1024:out['failure']='binary-size-cap';return 1
  if not step('wasm-throw-control',wasm_new+['-fignore-exceptions','-DWALKTHU_THROW_CONTROL',BASE/'catch-control.cc',*wasm_flags,'-o',root/'wasm-throw.wasm'],20):return 1
  out['binaries']['wasm-throw']={'sha256':sha(root/'wasm-throw.wasm'),'bytes':(root/'wasm-throw.wasm').stat().st_size}
  out['completed']=True;return 0
 except Exception as error:
  out['error']=str(error);out['failure']=out.get('failure','preflight-or-exception');raise
 finally:
  out['wall_s']=time.monotonic()-start;out['cumulative_wall_s']=time.time()-budget['first_start_epoch_s']
  out['source_unchanged']=matching({str(HERE/name):digest for name,digest in out['source_freeze'].items()}) and matching(out.get('reused_source_freeze',{}))
  out['artifact_bytes']=sum(p.stat().st_size for p in root.rglob('*') if p.is_file())
  if not out['source_unchanged'] or out['artifact_bytes']>512*1024*1024:out['failure']='source-or-artifact-cap';out['completed']=False;write();return 1
  write();print(json.dumps(out))
if __name__=='__main__':raise SystemExit(main())
