#!/usr/bin/env python3
"""Freeze actual ROOT sources/tools for types, production-rule lint and Metro; never execute JS."""
import pathlib,hashlib,json,os,re,subprocess
HERE=pathlib.Path(__file__).resolve().parent;MODULE=HERE.parent;OWN=MODULE.parents[3];ROOT=pathlib.Path('/workspace/scratch/indoor-runtime');DEPS=ROOT/'node_modules'
NODE=pathlib.Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
TEXT={'.ts','.tsx','.mts','.mjs','.js','.cjs','.flow'}
def pin(p):
 with p.open('rb')as stream:sha=hashlib.file_digest(stream,'sha256').hexdigest()
 return {'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha}
def resolve_package(name,start):
 for parent in [start,*start.parents]:
  candidate=parent/'node_modules'/name/'package.json'
  if candidate.is_file():return candidate.parent.resolve()
 return None
def main():
 files=set();packages={};optional_missing=[];required_missing=[]
 # The exact inspected/controlled app bodies must match production, including the
 # one required mock reset completion; old source receipts remain immutable.
 checked=json.loads((MODULE/'witness-v2/cleanup-plan.json').read_text());equal={}
 fixture=MODULE/'witness-v2/hook-cleanup.test.tsx';delta=json.loads((MODULE/'witness-v2/cleanup-fixture-completion.json').read_text())
 assert pin(fixture)['sha256']==delta['corrected_sha256']
 assert hashlib.sha256(fixture.read_bytes().replace(delta['literal_new'].encode(),delta['literal_old'].encode())).hexdigest()==delta['original_sha256']
 for path,meta in checked['inputs'].items():
  source=pathlib.Path(path)
  if not str(source).startswith(str(OWN)+'/')or source.suffix not in TEXT:continue
  if source==fixture:meta=pin(fixture)
  actual=ROOT/source.relative_to(OWN)
  if not actual.is_file():raise RuntimeError('actual-ROOT-import-absent:'+str(actual.relative_to(ROOT)))
  current=pin(actual)
  assert current['sha256']==meta['sha256']and current['bytes']==meta['bytes'],('actual-ROOT-source-not-current-checked-source',str(actual))
  files.add(actual);equal[str(actual.relative_to(ROOT))]=current['sha256']
 module=ROOT/MODULE.relative_to(OWN)
 scope=sorted(str(p.relative_to(ROOT))for directory in [module,module/'ui',module/'witness-v2']for p in directory.iterdir()if p.is_file()and p.suffix in ['.ts','.tsx'])
 scope+=['apps/mobile/src/features/capture/NativeTrackingProvider.tsx','apps/mobile/src/features/capture/NativeTrackingProvider.test.ts','apps/web/src/components/viewer/indoor-tracking/native-provider.ts','apps/web/src/components/viewer/indoor-tracking/native-provider-native-basalt-v2.ts']
 assert len(scope)==len(set(scope));(HERE/'lint-scope.json').write_text(json.dumps(scope,indent=2)+'\n')
 for directory in [ROOT/'apps/mobile/src',ROOT/'packages/shared/src',ROOT/'apps/mobile/modules']:
  for path,dirs,names in os.walk(directory):
   dirs[:]=[x for x in dirs if x not in ['node_modules','.git','.gradle','.cxx','__pycache__','results','api-check','owner-check','metro-check','build']]
   for name in names:
    p=pathlib.Path(path)/name
    if p.suffix in TEXT or p.suffix in ['.java','.kt']:files.add(p)
 for p in [ROOT/'apps/mobile/tsconfig.json',ROOT/'apps/web/eslint.config.mjs',ROOT/'apps/mobile/package.json',ROOT/'package.json',ROOT/'package-lock.json']:files.add(p)
 # Close literal relative imports and adjacent declarations in current source,
 # and enumerate external source-package imports for exact installed tool closure.
 queue=list(files);seen=set();external=set();missing=[]
 def resolve(path):
  candidates=[path,*(path.with_suffix(ext)for ext in ['.ts','.tsx','.mts','.mjs','.js','.d.ts','.d.mts']),path/'index.ts',path/'index.tsx']if path.suffix else[path,*(pathlib.Path(str(path)+ext)for ext in ['.ts','.tsx','.mts','.mjs','.js','.d.ts','.d.mts']),path/'index.ts',path/'index.tsx']
  return[p for p in candidates if p.is_file()]
 while queue:
  p=queue.pop()
  if p in seen:continue
  seen.add(p)
  if p.suffix not in TEXT:continue
  for spec in re.findall(r"(?:from\s*|import\s*\(\s*|import\s*|require\s*\(\s*)[\"']([^\"']+)[\"']",p.read_text()):
   if spec.startswith('.'):
    target=pathlib.Path(os.path.abspath(p.parent/spec));found=resolve(target)
    # Static images/assets are inputs as well. Optional generated CommonJS probes
    # are not treated as source imports; actual JS runtime imports must exist.
    if not found:missing.append({'importer':str(p),'specifier':spec})
    queue.extend(found)
   elif re.fullmatch(r'[A-Za-z0-9_@./:$-]+',spec) and not spec.startswith(('node:','@/','/')):external.add(('/'.join(spec.split('/')[:2])if spec.startswith('@')else spec.split('/')[0],p.parent))
 if missing:raise RuntimeError('actual-source-import-absent:'+json.dumps(missing))
 files.update(seen)
 processing=ROOT/'experiments/basalt-generic-native-worker/processing-source.json';assert pin(processing)['sha256']=='9da62b1b4069b2bbf16d877bea6d0807556cd08ce1299b2d54e95d11cfa719c7'
 processing_meta=json.loads(processing.read_text());assert len(processing_meta['sources'])==20;files.add(processing)
 for entry in processing_meta['sources']:
  source=ROOT/entry['path'];meta=pin(source);assert meta['sha256']==entry['sha256']and meta['bytes']==entry['bytes'];files.add(source)
 gradle=ROOT/'apps/mobile/modules/walkthu-vio-assets/android/build.gradle';assert '26771ae75d52ec49442b5c50a170469a3c840b9e1fc36c934b110105171f9901'in gradle.read_text();files.add(gradle)
 crypto=json.loads((DEPS/'crypto-js/package.json').read_text());mobile=json.loads((ROOT/'apps/mobile/package.json').read_text());assert crypto['version']=='4.2.0'and crypto['browser']['crypto']is False and mobile['dependencies']['crypto-js']=='4.2.0'
 seeds={'metro','metro-resolver','expo','@expo/metro-config','babel-preset-expo','@babel/core','react','react-native','react-native-webview','expo-camera','expo-modules-core','crypto-js','@walkthrough/shared','typescript','eslint','eslint-config-next'}
 # Node builtins need no invented package pins. Their implementation is bound by
 # the actual Node executable; package files and optional misses are explicit.
 builtins={'assert','buffer','child_process','cluster','console','constants','crypto','dgram','diagnostics_channel','dns','domain','events','fs','http','http2','https','module','net','os','path','perf_hooks','process','punycode','querystring','readline','repl','stream','string_decoder','sys','test','timers','tls','trace_events','tty','url','util','v8','vm','wasi','worker_threads','zlib','async_hooks','inspector'}
 seeds-=builtins
 seeds.update('@types/'+p.name for p in (DEPS/'@types').iterdir()if p.is_dir()and(p/'package.json').is_file())
 declared_mobile_missing=sorted(name for name in {*mobile['dependencies'],*mobile['devDependencies']}if resolve_package(name,ROOT/'apps/mobile')is None)
 queue=[(name,ROOT,False)for name in sorted(seeds)]+[(name,ROOT/'apps/mobile',False)for name in sorted({*mobile['dependencies'],*mobile['devDependencies']})if name not in declared_mobile_missing]+[(name,start,False)for name,start in sorted(external)if name not in builtins]
 while queue:
  name,start,optional=queue.pop();package=resolve_package(name,start)
  if package is None:(optional_missing if optional else required_missing).append(name);continue
  if str(package)in packages:continue
  meta=json.loads((package/'package.json').read_text());packages[str(package)]={'name':meta['name'],'version':meta.get('version'),'package_json_sha256':pin(package/'package.json')['sha256']}
  for directory,dirs,names in os.walk(package):
   dirs[:]=[x for x in dirs if x not in ['node_modules','.git','.gradle','.cxx','__pycache__','.cache']]
   for filename in names:
    p=pathlib.Path(directory)/filename
    if p.is_file()and(p.suffix.lower()in TEXT|{'.json','.node','.wasm','.png','.jpeg','.jpg','.gif','.svg','.ttf','.otf','.woff','.woff2'}or p.name.upper()in ['LICENSE','NOTICE','COPYING']):files.add(p)
  optional_deps=meta.get('optionalDependencies',{})
  for dependency in meta.get('dependencies',{}):queue.append((dependency,package,dependency in optional_deps))
  for dependency in optional_deps:queue.append((dependency,package,True))
 if required_missing:raise RuntimeError('required-installed-package-missing:'+json.dumps(sorted(set(required_missing))))
 for name in ['metro.config.cjs','babel.config.js','babel.config.cjs','app.config.ts','app.json','package.json']:
  p=ROOT/'apps/mobile'/name
  if p.is_file():files.add(p)
 files.update(p for p in HERE.iterdir()if p.is_file()and not p.name.endswith('plan.json'))
 files.update([MODULE/'api-check/run.py',MODULE/'api-check/verification.py',MODULE/'witness-v2/cleanup-plan.json',MODULE/'witness-v2/cleanup-fixture-completion.json',NODE,pathlib.Path('/usr/bin/timeout'),pathlib.Path('/workspace/scratch/rgbd-odometry-venv/bin/python')])
 for name in ['cleanup-attempt-1','startup-completion','types-completion']:
  directory=OWN/'docs/research/native-basalt-android-host/frontend-witness-v2'/name
  files.update(p for p in directory.iterdir()if p.is_file())
 commands=[{'label':'actual-ROOT-full-mobile-types','cap_s':100,'argv':[str(NODE),'--max-old-space-size=1024',str(DEPS/'typescript/bin/tsc'),'--noEmit','--project',str(ROOT/'apps/mobile/tsconfig.json')]},{'label':'actual-ROOT-current-module-es2022','cap_s':80,'argv':[str(NODE),'--max-old-space-size=384',str(DEPS/'typescript/bin/tsc'),'--project',str(module/'witness-v2/tsconfig.json')]},{'label':'actual-ROOT-scoped-production-lint','cap_s':90,'argv':[str(NODE),'--max-old-space-size=384',str(HERE/'lint.mjs'),'{OUT}']},{'label':'actual-ROOT-android-selector-metro','cap_s':240,'argv':[str(NODE),'--max-old-space-size=512',str(HERE/'build.cjs'),'{OUT}']}]
 plan={'schema':'native-basalt-actual-current-app-closure-plan/v3','receipt_schema':'native-basalt-actual-current-app-closure-receipt/v3','status':'frozen-unrun-awaiting-resource-lease','module_root':str(MODULE),'cpu':2,'whole_cap_s':600,'work_cap_s':570,'outer':'Bash time -p; timeout --signal=TERM --kill-after=5s 595s','owned_rss_bytes':1342177280,'physical_estimate_bytes':1610612736,'node_heap_bytes_by_phase':[1073741824,402653184,402653184,536870912],'memory_scope':'Sequential Node children, heaps per process not aggregate. Metro maxWorkers1 uses in-process transform worker in installed WorkerFarm; all helper descendants remain under sampled total owned RSS1.25GiB/engineering forecast1.5GiB, not a hard reservation.','tmp_reserve_bytes':536870912,'overlay_reserve_bytes':134217728,'output_cap_bytes':16777216,'output_root':'/workspace/scratch/native-basalt-current-app-closure-external','output_storage':'Mechanically derived runner changes only output-root literal; all original resource, source, whole, publication and owned-group guards remain exact. Generated bundle/cache stay on overlay; tmp512MiB reserve remains mandatory.','counts':{'full_current_mobile_type_scopes':1,'current_module_es2022_scopes':1,'scoped_production_lint_files':len(scope),'actual_production_android_metro_bundle':1,'reused_actual_cleanup_controls':3,'reused_actual_source_controls':51,'reused_actual_startup_controls':3,'android_runtime_executions':0},'commands':commands,'runtime_scope':'Actual ROOT full mobile configuration, current module/selector types, unchanged installed production lint rules and Metro/Expo Android production resolution and Hermes transform profile. Bundle is never evaluated. No Service, JNI, solver, sensor, WASM or GT execution.','configuration_delta':'Metro maxWorkers1, no shared transform cache, owned file-map cache and additive build-entry watchFolder; production resolver wrapper observes actual CryptoJS crypto:false result without replacing its decision. Lint uses unchanged exported production rules at ROOT base for explicit paths, no suppression/fix/cache.','production_git_head':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),'checked_git_head':subprocess.check_output(['git','rev-parse','HEAD'],cwd=OWN,text=True).strip(),'production_source_equal_to_checked_source':equal,'current20_processing_sha256':pin(processing)['sha256'],'current_assets_manifest_sha256':'26771ae75d52ec49442b5c50a170469a3c840b9e1fc36c934b110105171f9901','lint_scope':scope,'dependency_packages':packages,'declared_mobile_dependencies_not_installed':declared_mobile_missing,'optional_dependency_names_not_installed':sorted(set(optional_missing)),'inputs':{str(p):pin(p)for p in sorted(files)}}
 data=(json.dumps(plan,indent=2,sort_keys=True)+'\n').encode();(HERE/'source-plan.json').write_bytes(data);print(json.dumps({'plan_sha256':hashlib.sha256(data).hexdigest(),'inputs':len(files),'packages':len(packages),'input_bytes':sum(meta['bytes']for meta in plan['inputs'].values()),'optional_missing':len(set(optional_missing)),'counts':plan['counts']}))
if __name__=='__main__':main()
