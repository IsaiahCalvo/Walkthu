#!/usr/bin/env python3
"""Freeze the reviewed app/cache-visibility fixes against actual ROOT; metadata only."""
import copy,hashlib,json,os,pathlib,subprocess
from importlib.util import spec_from_file_location,module_from_spec
HERE=pathlib.Path(__file__).resolve().parent;MODULE=HERE.parent;OWN=MODULE.parents[3];ROOT=pathlib.Path('/workspace/scratch/indoor-runtime')
TEXT={'.ts','.tsx','.mts','.mjs','.js','.cjs','.flow'}
def canonical(v):return (json.dumps(v,indent=2,sort_keys=True)+'\n').encode()
def pin(p):
 with p.open('rb')as f:sha=hashlib.file_digest(f,'sha256').hexdigest()
 return {'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha}
def load(name,path):
 spec=spec_from_file_location(name,path);m=module_from_spec(spec);spec.loader.exec_module(m);return m

def resolve_package(name,start):
 for parent in [start,*start.parents]:
  p=parent/'node_modules'/name/'package.json'
  if p.is_file():return p.parent.resolve()
 return None

def main():
 base_path=HERE/'source-plan.json';base_bytes=base_path.read_bytes();assert hashlib.sha256(base_bytes).hexdigest()=='cfc935fe7e1076eda1d84058f0082c21dc5b3bb30ab0a4f14761e671c6fda6f3';base=json.loads(base_bytes)
 prior=json.loads((HERE/'app-only-freeze.json').read_text());old_bytes=pathlib.Path(prior['full_plan_path']).read_bytes();assert hashlib.sha256(old_bytes).hexdigest()==prior['full_plan_sha256'];old=json.loads(old_bytes);new=copy.deepcopy(old)
 allowed_rel=['apps/mobile/modules/walkthu-native-basalt/'+name for name in ['NativeBasaltIndoorSession.tsx','NativeBasaltWitnessIndoorSession.tsx','native-context.ts','witness-v2/gray.ts','witness-v2/proof.ts','witness-v2/proof-derivation.json','ui/NativeBasaltIndoorSession.test.tsx','witness-v2/NativeBasaltWitnessIndoorSession.test.tsx']]
 allowed={str(root/rel)for root in [OWN,ROOT]for rel in allowed_rel}|{str(HERE/'build.cjs'),str(HERE/'lint-scope.json')}
 changes=[]
 for path,meta in old['inputs'].items():
  actual=pin(pathlib.Path(path))
  if actual!=meta:
   assert path in allowed,('unapproved-source-drift',path)
   changes.append({'path':path,'before':meta,'after':actual});new['inputs'][path]=actual
 for rel in allowed_rel+['apps/mobile/src/types/native-basalt-crypto.d.ts']:
  assert pin(OWN/rel)['sha256']==pin(ROOT/rel)['sha256'],('actual-ROOT-must-contain-reviewed-source',rel)
 processing=ROOT/'experiments/basalt-generic-native-worker/processing-source.json';assert pin(processing)['sha256']=='9da62b1b4069b2bbf16d877bea6d0807556cd08ce1299b2d54e95d11cfa719c7'
 pmeta=json.loads(processing.read_text());assert len(pmeta['sources'])==20
 for row in pmeta['sources']:
  actual=pin(ROOT/row['path']);assert actual['sha256']==row['sha256']and actual['bytes']==row['bytes']
 assert '26771ae75d52ec49442b5c50a170469a3c840b9e1fc36c934b110105171f9901'in(ROOT/'apps/mobile/modules/walkthu-vio-assets/android/build.gradle').read_text()
 # Existing installed peers can be reached from real symlink targets by Metro's
 # unchanged production resolver. Admit their exact cached bytes prospectively.
 packages=copy.deepcopy(old['dependency_packages']);queue=[pathlib.Path(p)for p in packages];seen=set();missing_peers=[];optional_missing=[];added=[]
 while queue:
  package=queue.pop()
  if package in seen:continue
  seen.add(package);meta=json.loads((package/'package.json').read_text())
  if str(package)not in packages:
   packages[str(package)]={'name':meta['name'],'version':meta.get('version'),'package_json_sha256':pin(package/'package.json')['sha256']};added.append(str(package))
   for directory,dirs,names in os.walk(package):
    dirs[:]=[x for x in dirs if x not in ['node_modules','.git','.gradle','.cxx','__pycache__','.cache']]
    for filename in names:
     p=pathlib.Path(directory)/filename
     if p.is_file()and(p.suffix.lower()in TEXT|{'.json','.node','.wasm','.png','.jpeg','.jpg','.gif','.svg','.ttf','.otf','.woff','.woff2'}or p.name.upper()in ['LICENSE','NOTICE','COPYING']):new['inputs'][str(p)]=pin(p)
  optional=meta.get('optionalDependencies',{})
  for name in set(meta.get('dependencies',{}))|set(optional):
   found=resolve_package(name,package)
   if found is None:
    if name not in optional:raise RuntimeError('required-existing-installed-dependency-missing:'+name)
    optional_missing.append(name)
   else:queue.append(found)
  for name in meta.get('peerDependencies',{}):
   found=resolve_package(name,package)
   if found is None:missing_peers.append({'package':meta['name'],'peer':name,'optional':meta.get('peerDependenciesMeta',{}).get(name,{}).get('optional',False)})
   else:queue.append(found)
 manifests=[];roots=set()
 for package in sorted(packages):
  p=pathlib.Path(package)/'package.json';meta=pin(p);assert meta['sha256']==packages[package]['package_json_sha256'];new['inputs'][str(p)]=meta
  ancestors=[pathlib.Path(package),*pathlib.Path(package).parents];install=next((x for x in ancestors if x.name=='node_modules'),pathlib.Path(package));roots.add(str(install));manifests.append({'packageJson':str(p),'realpath':meta['realpath'],'bytes':meta['bytes'],'sha256':meta['sha256'],'name':packages[package]['name'],'version':packages[package]['version']})
 visibility={'schema':'native-basalt-pinned-installed-dependency-visibility/v1','installationRoots':sorted(roots),'packages':manifests,'scope':'Derived solely from actual already-installed package manifest realpaths, including cached peer closure. No package alias, fallback resolver, download or shared cache mutation.'}
 visibility_path=HERE/'dependency-watch-roots.json';visibility_path.write_bytes(canonical(visibility))
 scope=json.loads((HERE/'lint-scope.json').read_text());leaf='apps/mobile/src/types/native-basalt-crypto.d.ts'
 if leaf not in scope:scope.append(leaf);scope.sort()
 (HERE/'lint-scope.json').write_bytes(canonical(scope));new['inputs'][str(HERE/'lint-scope.json')]=pin(HERE/'lint-scope.json')
 for rel in ['apps/mobile/src/types/native-basalt-crypto.d.ts']:
  for root in [OWN,ROOT]:new['inputs'][str(root/rel)]=pin(root/rel)
 extra=[MODULE/'witness-v2/proof-derivation.json',ROOT/'apps/mobile/modules/walkthu-native-basalt/witness-v2/proof-derivation.json',HERE/'build.cjs',HERE/'vitest.guard.config.ts',HERE/'app-source-fixes.json',HERE/'unaffected-processing.json',visibility_path,pathlib.Path(__file__).resolve()]
 # Bind the actual failed whole and both independently passing type children.
 failed=pathlib.Path('/workspace/scratch/native-basalt-current-app-closure-external/f18c2228-87b2-42f5-8146-aed22ed6cdf7');r=json.loads((failed/'receipt.json').read_text());assert r['status']=='failed'and r['source_pre_post_held']and r['source_final_held']and not r['remaining_owned']and all(r['group_absence'].values());assert[p['exit_code']for p in r['phases']]==[0,1,1,0]
 caller=pathlib.Path('/tmp/walkthu-native-basalt-owner-callers/434a4be0-7ec7-4846-8329-98491b2a78c1');assert json.loads((caller/'caller-result.json').read_text())['actual_exit_code']==1
 extra.extend([failed/'receipt.json',failed/'post-write-observation.json',failed/'scoped-lint-summary.json',failed/'actual-ROOT-android-selector-metro.stderr',caller/'caller-result.json',caller/'outer.time'])
 for p in extra:new['inputs'][str(p)]=pin(p)
 node='/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node'
 for command in new['commands']:
  if command['label'] in ['actual-ROOT-current-module-es2022','actual-ROOT-scoped-production-lint']:command['cap_s']=120
 new['commands']=[{'label':'actual-no-processor-camera-guards2','cap_s':40,'argv':[node,'--max-old-space-size=256',str(ROOT/'node_modules/vitest/vitest.mjs'),'run','--config',str(HERE/'vitest.guard.config.ts')]},*new['commands']]
 new.update(schema='native-basalt-source-fixed-current-app-plan/v1',receipt_schema='native-basalt-source-fixed-current-app-receipt/v1',status='frozen-unrun-awaiting-resource-lease')
 new['dependency_packages']=packages;new['added_already_installed_peer_packages']=added;new['uninstalled_declared_peers_not_fabricated']=missing_peers;new['additional_missing_optional_packages']=sorted(set(optional_missing));new['dependency_installation_watch_roots']=sorted(roots)
 new['lint_scope']=scope;new['counts']['scoped_production_lint_files']=len(scope);new['counts']['new_no_processor_camera_controls']=2
 new['source_fix_delta']=changes;new['current_fix_git_head']=subprocess.check_output(['git','rev-parse','HEAD'],cwd=OWN,text=True).strip();new['current_ROOT_git_head']=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
 new['configuration_delta']='Owned file-map cache directory created. Actual pinned resolved dependency installation roots added to watchFolders so ROOT installed symlink targets are visible. Production resolver/serializer/transform decisions unchanged; no aliases/download/shared cache mutations. UI render guards use state-backed processor, exact wrappers/callbacks unchanged; three references moved to declaration-only type leaf. Original20processing/2677 asset pins unchanged.'
 data=canonical(new);sha=hashlib.sha256(data).hexdigest();diff=load('closure_diff',HERE/'freeze-completion.py').diff;delta={'schema':'native-basalt-closure-plan-exact-json-delta/v1','base_plan_sha256':hashlib.sha256(base_bytes).hexdigest(),'new_plan_sha256':sha,'operations':diff(base,new)};delta_bytes=canonical(delta);delta_path=HERE/'source-fixed-delta.json';delta_path.write_bytes(delta_bytes);assert load('closure_derive',HERE/'derive-completion.py').reconstruct(base_bytes,delta)==data
 out=pathlib.Path('/workspace/scratch/native-basalt-current-app-closure-external/plans')/sha;out.mkdir(parents=True,exist_ok=True);full=out/'source-fixed-plan.json';full.write_bytes(data)
 manifest={'schema':'native-basalt-source-fixed-current-app-freeze/v1','base_plan_path':str(base_path),'base_plan_sha256':hashlib.sha256(base_bytes).hexdigest(),'delta_path':str(delta_path),'delta_sha256':hashlib.sha256(delta_bytes).hexdigest(),'full_plan_path':str(full),'full_plan_sha256':sha,'full_plan_bytes':len(data),'inputs':len(new['inputs']),'input_bytes':sum(x['bytes']for x in new['inputs'].values()),'counts':new['counts'],'commands':new['commands'],'whole_cap_s':1000,'work_cap_s':970,'owned_rss_bytes':1342177280,'physical_estimate_bytes':1610612736,'proposed_minor_reserve_bytes':2550136832,'installation_roots':sorted(roots),'added_existing_peer_packages':len(added),'production_source_and_asset_scopes':'Only approved module render/declaration changes,20processing/2677 unchanged; no native/model/profile/quality/cadence/default changes.'}
 (HERE/'source-fixed-freeze.json').write_bytes(canonical(manifest));print(json.dumps(manifest),flush=True)
if __name__=='__main__':main()
