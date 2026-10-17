#!/usr/bin/env python3
"""Small reversible successor to the retained source-fixed plan; metadata only."""
import copy,hashlib,json,pathlib,re,subprocess
from importlib.util import spec_from_file_location,module_from_spec
HERE=pathlib.Path(__file__).resolve().parent;OWN=HERE.parents[4];ROOT=pathlib.Path('/workspace/scratch/indoor-runtime')
def canonical(v):return(json.dumps(v,indent=2,sort_keys=True)+'\n').encode()
def pin(p):
 with p.open('rb')as f:sha=hashlib.file_digest(f,'sha256').hexdigest()
 return{'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha}
def load(name,p):
 spec=spec_from_file_location(name,p);m=module_from_spec(spec);spec.loader.exec_module(m);return m
def main():
 prior=json.loads((HERE/'source-fixed-freeze.json').read_text());base_path=pathlib.Path(prior['full_plan_path']);base_bytes=base_path.read_bytes();assert hashlib.sha256(base_bytes).hexdigest()=='1e868108ace1d3ef69cfe00c6b3cf6df05f053ef95b1d759c6517e33e99f85cd';base=json.loads(base_bytes);new=copy.deepcopy(base)
 rels=['apps/mobile/modules/walkthu-native-basalt/NativeBasaltWitnessIndoorSession.tsx','apps/mobile/modules/walkthu-native-basalt/witness-v2/NativeBasaltWitnessIndoorSession.test.tsx','apps/mobile/src/features/capture/NativeTrackingProvider.tsx','apps/mobile/src/features/capture/NativeTrackingProvider.test.ts']
 allowed={str(r/p)for r in [OWN,ROOT]for p in rels}|{str(HERE/'build.cjs')};changes=[]
 for path,meta in base['inputs'].items():
  actual=pin(pathlib.Path(path))
  if actual!=meta:
   assert path in allowed,('unapproved-source-drift',path);changes.append({'path':path,'before':meta,'after':actual});new['inputs'][path]=actual
 for rel in rels:assert pin(OWN/rel)['sha256']==pin(ROOT/rel)['sha256'],('ROOT-source-not-integrated',rel)
 # Exact relative source closure of the changed controls and production boundaries.
 queue=[OWN/p for p in rels];seen=set()
 while queue:
  p=queue.pop().resolve()
  if p in seen:continue
  seen.add(p);new['inputs'][str(p)]=pin(p)
  if p.suffix not in ['.ts','.tsx','.mts','.mjs','.js','.cjs']:continue
  text=p.read_text()
  for relative in re.findall(r'''(?:from\s*|import\s*\(|require\s*\()?["'](\.[^"']+)["']''',text):
   target=p.parent/relative;candidates=[target,target.with_suffix('.ts'),target.with_suffix('.tsx'),target.with_suffix('.mts'),target.with_suffix('.mjs'),target.with_suffix('.js'),target.with_suffix('.cjs'),target/'index.ts',target/'index.tsx',target/'index.js']
   found=next((q for q in candidates if q.is_file()),None)
   if found:queue.append(found)
   elif re.search(r'(?:from\s*|import\s*\(|require\s*\()["\']'+re.escape(relative),text):raise RuntimeError('relative-source-import-missing:'+str(target))
 for name in ['phase-journal.cjs','phase-journal.test.cjs','vitest.auxiliary.config.ts','freeze-auxiliary-phases.py']:new['inputs'][str(HERE/name)]=pin(HERE/name)
 # Current app/algorithm assets stay byte-exact; this is auxiliary delivery and host observations.
 processing=ROOT/'experiments/basalt-generic-native-worker/processing-source.json';assert pin(processing)['sha256']=='9da62b1b4069b2bbf16d877bea6d0807556cd08ce1299b2d54e95d11cfa719c7'
 for x in json.loads(processing.read_text())['sources']:assert pin(ROOT/x['path'])['sha256']==x['sha256']
 assert '26771ae75d52ec49442b5c50a170469a3c840b9e1fc36c934b110105171f9901'in(ROOT/'apps/mobile/modules/walkthu-vio-assets/android/build.gradle').read_text()
 oldout=pathlib.Path('/workspace/scratch/native-basalt-current-app-closure-external/b9040cd4-c924-4bba-962b-1bb3e14163cd');r=json.loads((oldout/'receipt.json').read_text());assert r['source_final_held']and r['source_pre_post_held']and not r['remaining_owned']and all(r['group_absence'].values());assert[x['exit_code']for x in r['phases']]==[0,0,0,-15,0]
 for p in [oldout/'receipt.json',oldout/'post-write-observation.json',oldout/'scoped-lint-summary.json']:new['inputs'][str(p)]=pin(p)
 node='/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node';oldcommands={x['label']:x for x in base['commands']}
 new['commands']=[{'label':'metro-host-phase-controls5','cap_s':30,'abort_on_failure':True,'argv':[node,'--max-old-space-size=256','--test',str(HERE/'phase-journal.test.cjs')]},{'label':'actual-CABI2-auxiliary-controls8','cap_s':60,'abort_on_failure':True,'argv':[node,'--max-old-space-size=384',str(ROOT/'node_modules/vitest/vitest.mjs'),'run','--config',str(HERE/'vitest.auxiliary.config.ts')]},*[oldcommands[k]for k in ['actual-ROOT-current-module-es2022','actual-ROOT-full-mobile-types','actual-ROOT-scoped-production-lint','actual-ROOT-android-selector-metro']]]
 new.update(schema='native-basalt-auxiliary-phases-current-app-plan/v1',receipt_schema='native-basalt-auxiliary-phases-current-app-receipt/v1',status='frozen-authorized-once-after-fresh-admission',configuration_delta='Effect-owned auxiliary delivery with genuine current controller scope; no pose/floor authority. Research host-monotonic Metro phase observations only. Production resolver/maxWorkers1/240s and algorithm/model/source20/2677 unchanged.',source_fix_delta=changes)
 new['counts'].update(new_no_processor_camera_controls=0,new_auxiliary_controls=8,new_metro_phase_controls=5,historical_no_processor_controls_not_reexecuted=2)
 data=canonical(new);sha=hashlib.sha256(data).hexdigest();delta={'schema':'native-basalt-closure-plan-exact-json-delta/v1','base_plan_sha256':hashlib.sha256(base_bytes).hexdigest(),'new_plan_sha256':sha,'operations':load('diff_aux',HERE/'freeze-completion.py').diff(base,new)};d=canonical(delta);dp=HERE/'auxiliary-phases-delta.json';dp.write_bytes(d);assert load('derive_aux',HERE/'derive-completion.py').reconstruct(base_bytes,delta)==data
 directory=pathlib.Path('/workspace/scratch/native-basalt-current-app-closure-external/plans')/sha;directory.mkdir(parents=True,exist_ok=True);full=directory/'auxiliary-phases-plan.json';full.write_bytes(data)
 manifest={'schema':'native-basalt-auxiliary-phases-freeze/v1','base_plan_path':str(base_path),'base_plan_sha256':delta['base_plan_sha256'],'previous_base_chain':{'original_base':prior['base_plan_path'],'original_sha256':prior['base_plan_sha256'],'delta':prior['delta_path'],'delta_sha256':prior['delta_sha256']},'delta_path':str(dp),'delta_sha256':hashlib.sha256(d).hexdigest(),'full_plan_path':str(full),'full_plan_sha256':sha,'inputs':len(new['inputs']),'input_bytes':sum(x['bytes']for x in new['inputs'].values()),'full_plan_bytes':len(data),'delta_bytes':len(d),'counts':new['counts'],'commands':new['commands'],'whole_cap_s':1000,'work_cap_s':970,'owned_rss_bytes':1342177280,'physical_estimate_bytes':1610612736,'proposed_minor_reserve_bytes':536870912,'source_commit':subprocess.check_output(['git','rev-parse','HEAD'],cwd=OWN,text=True).strip()}
 (HERE/'auxiliary-phases-freeze.json').write_bytes(canonical(manifest));print(json.dumps(manifest),flush=True)
if __name__=='__main__':main()
