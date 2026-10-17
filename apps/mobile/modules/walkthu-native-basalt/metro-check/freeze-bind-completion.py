#!/usr/bin/env python3
"""Freeze only the reviewed two-line bind-helper correction and its remaining checks."""
import copy,hashlib,json,pathlib
from importlib.util import spec_from_file_location,module_from_spec
HERE=pathlib.Path(__file__).resolve().parent;OWN=HERE.parents[4];ROOT=pathlib.Path('/workspace/scratch/indoor-runtime')
def canonical(v):return(json.dumps(v,indent=2,sort_keys=True)+'\n').encode()
def pin(p):
 with p.open('rb')as f:sha=hashlib.file_digest(f,'sha256').hexdigest()
 return{'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha}
def load(name,p):
 spec=spec_from_file_location(name,p);m=module_from_spec(spec);spec.loader.exec_module(m);return m
def main():
 prior=json.loads((HERE/'auxiliary-phases-freeze.json').read_text());base_path=pathlib.Path(prior['full_plan_path']);base_bytes=base_path.read_bytes();assert hashlib.sha256(base_bytes).hexdigest()=='051c66e5ef632aefffe3d5eb881816484541ace3c817cfbcdd4cee1c3d1fd237';base=json.loads(base_bytes);new=copy.deepcopy(base)
 rel='apps/mobile/modules/walkthu-native-basalt/NativeBasaltWitnessIndoorSession.tsx';allowed={str(r/rel)for r in [OWN,ROOT]};changes=[]
 for path,meta in base['inputs'].items():
  actual=pin(pathlib.Path(path))
  if actual!=meta:
   assert path in allowed,('unapproved-source-drift',path);changes.append({'path':path,'before':meta,'after':actual});new['inputs'][path]=actual
 assert len(changes)==2 and pin(OWN/rel)['sha256']==pin(ROOT/rel)['sha256']
 # All previous actual proofs stay intact. The failed whole is never relabelled.
 previous=pathlib.Path('/workspace/scratch/native-basalt-current-app-closure-external/ce09b7e0-3407-42a5-bf07-f8378e5bb63c');r=json.loads((previous/'receipt.json').read_text());assert r['status']=='failed'and r['source_final_held']and r['source_pre_post_held']and not r['remaining_owned']and all(r['group_absence'].values());assert[x['exit_code']for x in r['phases']]==[0,0,0,0,1,0]
 for name in ['receipt.json','post-write-observation.json','metro-summary.json','metro-phases.json','scoped-lint-summary.json']:new['inputs'][str(previous/name)]=pin(previous/name)
 new['inputs'][str(pathlib.Path(__file__).resolve())]=pin(pathlib.Path(__file__).resolve())
 command={x['label']:x for x in base['commands']};new['commands']=[command['actual-CABI2-auxiliary-controls8'],command['actual-ROOT-scoped-production-lint']]
 new.update(schema='native-basalt-guarded-bind-completion-plan/v1',receipt_schema='native-basalt-guarded-bind-completion-receipt/v1',status='frozen-authorized-once-after-fresh-admission',whole_cap_s=300,work_cap_s=270,source_fix_delta=changes,configuration_delta='Only the two-line guarded sourceScope call through existing bind helper. Eight relevant auxiliary controls and actual55-file lint; no Metro/type/source51 repeat. Exact earlier type/Metro passes remain separately scoped to their original source; complete app gate remains to be run.')
 new['counts'].update(actual_production_android_metro_bundle=0,current_module_es2022_scopes=0,full_current_mobile_type_scopes=0,new_metro_phase_controls=0,new_auxiliary_controls=8)
 data=canonical(new);sha=hashlib.sha256(data).hexdigest();delta={'schema':'native-basalt-closure-plan-exact-json-delta/v1','base_plan_sha256':hashlib.sha256(base_bytes).hexdigest(),'new_plan_sha256':sha,'operations':load('bind_diff',HERE/'freeze-completion.py').diff(base,new)};d=canonical(delta);dp=HERE/'bind-completion-delta.json';dp.write_bytes(d);assert load('bind_derive',HERE/'derive-completion.py').reconstruct(base_bytes,delta)==data
 directory=pathlib.Path('/workspace/scratch/native-basalt-current-app-closure-external/plans')/sha;directory.mkdir(parents=True,exist_ok=True);full=directory/'bind-completion-plan.json';full.write_bytes(data)
 manifest={'schema':'native-basalt-bind-completion-freeze/v1','base_plan_path':str(base_path),'base_plan_sha256':delta['base_plan_sha256'],'delta_path':str(dp),'delta_sha256':hashlib.sha256(d).hexdigest(),'full_plan_path':str(full),'full_plan_sha256':sha,'inputs':len(new['inputs']),'input_bytes':sum(x['bytes']for x in new['inputs'].values()),'full_plan_bytes':len(data),'delta_bytes':len(d),'commands':new['commands'],'counts':new['counts'],'whole_cap_s':300,'work_cap_s':270,'owned_rss_bytes':1342177280,'physical_estimate_bytes':1610612736,'proposed_minor_reserve_bytes':536870912}
 (HERE/'bind-completion-freeze.json').write_bytes(canonical(manifest));print(json.dumps(manifest),flush=True)
if __name__=='__main__':main()
