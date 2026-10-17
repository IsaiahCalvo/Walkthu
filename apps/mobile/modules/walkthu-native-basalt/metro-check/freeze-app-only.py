#!/usr/bin/env python3
"""Compose three actual process-control proofs and freeze unchanged app checks; no JS execution."""
import copy,hashlib,json,pathlib,subprocess
from importlib.util import spec_from_file_location,module_from_spec
HERE=pathlib.Path(__file__).resolve().parent;ROOT=pathlib.Path('/workspace/scratch/indoor-runtime')
def canonical(value):return (json.dumps(value,indent=2,sort_keys=True)+'\n').encode()
def pin(p):
 with p.open('rb')as stream:sha=hashlib.file_digest(stream,'sha256').hexdigest()
 return {'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha}
def load_module(name,path):
 spec=spec_from_file_location(name,path);m=module_from_spec(spec);spec.loader.exec_module(m);return m

def main():
 base_path=HERE/'source-plan.json';base_bytes=base_path.read_bytes();assert hashlib.sha256(base_bytes).hexdigest()=='cfc935fe7e1076eda1d84058f0082c21dc5b3bb30ab0a4f14761e671c6fda6f3';base=json.loads(base_bytes)
 previous=json.loads((HERE/'completion-freeze.json').read_text());old_bytes=pathlib.Path(previous['full_plan_path']).read_bytes();assert hashlib.sha256(old_bytes).hexdigest()==previous['full_plan_sha256'];old=json.loads(old_bytes)
 for path,meta in old['inputs'].items():assert pin(pathlib.Path(path))==meta,('unchanged-controlled-source-drift',path)
 first=pathlib.Path('/workspace/scratch/native-basalt-current-app-closure-external/6ae4a326-fce3-46d9-bb2d-d0b7b7e499f2/receipt.json');f=json.loads(first.read_text());assert f['status']=='failed'and f['source_final_held']and not f['remaining_owned']and all(f['group_absence'].values())and[p['exit_code']for p in f['phases']]==[3,0]and f['phases'][0]['source_held_before_independent_continuation']
 stage=pathlib.Path('/workspace/scratch/native-basalt-current-app-closure-external/85796cff-6014-4f41-b051-cbb15b999506');r=json.loads((stage/'receipt.json').read_text());assert r['status']=='passed'and r['source_pre_post_held']and r['source_final_held']and not r['remaining_owned']and all(r['group_absence'].values())and r['phases'][0]['exit_code']==0
 caller=pathlib.Path('/tmp/walkthu-native-basalt-owner-callers/c60f0ee2-2b0c-4764-bea7-f7ade5d12d48');actual=json.loads((caller/'caller-result.json').read_text());assert actual['actual_exit_code']==0
 controls=json.loads((stage/'actual-remaining-supervisor-controls2.stdout').read_text());assert controls['status']=='passed'and controls['count']==2 and[row['control']for row in controls['controls']]==['timeout','source-fatal']
 witnesses=[{'control':'normal-failure','receipt':str(first),'receipt_sha256':pin(first)['sha256'],'actual_exit_codes':[3,0],'expected_supervisor_status':'failed','source_final_held':True}];extra=[first,first.parent/'post-write-observation.json']
 for row in controls['controls']:
  p=pathlib.Path(row['receipt']);assert pin(p)['sha256']==row['receipt_sha256'];d=json.loads(p.read_text());assert d['status']=='failed'and not d['remaining_owned']and all(d['group_absence'].values())
  if row['control']=='timeout':assert[p['exit_code']for p in d['phases']]==[-15,0]and d['source_final_held']and d['phases'][0]['child_cap_exceeded']and d['phases'][0]['source_held_before_independent_continuation']
  else:assert len(d['phases'])==1 and d['phases'][0]['exit_code']==3 and 'input-guard:'in d['error']and d.get('source_final_held')is not True
  witnesses.append(row);extra.extend([p,p.parent/'post-write-observation.json'])
 new=copy.deepcopy(old);new.update(schema='native-basalt-qualified-current-app-completion-plan/v1',receipt_schema='native-basalt-qualified-current-app-completion-receipt/v1',status='frozen-unrun-awaiting-resource-lease')
 assert new['commands'][0]['label']=='actual-independent-supervisor-controls3';new['commands']=new['commands'][1:]
 assert[label['cap_s']for label in new['commands']]==[80,90,240,300]
 del new['counts']['new_actual_supervisor_controls'];new['counts']['reused_actual_supervisor_cases']=3
 new['supervisor_qualification']={'source_sha256':pin(HERE/'completion-run.py')['sha256'],'cases':witnesses,'remaining_control_stage_actual_exit_code':0,'remaining_control_stage_outer_elapsed_s':actual['outer_driver_elapsed_s'],'scope':'Three distinct actual process controls, not repeated; different explicit orchestration budgets preserved. App/type/lint/Metro remain unexecuted. Original209.027s and113.968s attempts remain FAILED.'}
 new['completion_observed_git_head']=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
 new['commands_scope']='Only still-unexecuted current module ES2022,54-file production lint,actual production Metro and full mobile types; no authored control rerun or native/model/GT execution.'
 extra.extend([stage/'receipt.json',stage/'post-write-observation.json',stage/'actual-remaining-supervisor-controls2.stdout',caller/'caller-result.json',caller/'outer.time',HERE/'remaining-controls-plan.json',HERE/'completion-remaining-controls.py',HERE/'remaining-controls-derivation.json',HERE/'freeze-remaining-controls.py',pathlib.Path(__file__).resolve()])
 for p in extra:new['inputs'][str(p)]=pin(p)
 data=canonical(new);sha=hashlib.sha256(data).hexdigest();diff=load_module('closure_delta',HERE/'freeze-completion.py').diff;delta={'schema':'native-basalt-closure-plan-exact-json-delta/v1','base_plan_sha256':hashlib.sha256(base_bytes).hexdigest(),'new_plan_sha256':sha,'operations':diff(base,new)};delta_bytes=canonical(delta);delta_path=HERE/'app-only-delta.json';delta_path.write_bytes(delta_bytes)
 derive=load_module('closure_derive',HERE/'derive-completion.py');assert derive.reconstruct(base_bytes,delta)==data
 out=pathlib.Path('/workspace/scratch/native-basalt-current-app-closure-external/plans')/sha;out.mkdir(parents=True,exist_ok=True);full_path=out/'app-only-plan.json';full_path.write_bytes(data)
 manifest={'schema':'native-basalt-qualified-current-app-freeze/v1','base_plan_path':str(base_path),'base_plan_sha256':hashlib.sha256(base_bytes).hexdigest(),'delta_path':str(delta_path),'delta_sha256':hashlib.sha256(delta_bytes).hexdigest(),'full_plan_path':str(full_path),'full_plan_sha256':sha,'full_plan_bytes':len(data),'inputs':len(new['inputs']),'input_bytes':sum(m['bytes']for m in new['inputs'].values()),'counts':new['counts'],'commands':new['commands'],'whole_cap_s':new['whole_cap_s'],'work_cap_s':new['work_cap_s'],'owned_rss_bytes':new['owned_rss_bytes'],'physical_estimate_bytes':new['physical_estimate_bytes'],'proposed_minor_reserve_bytes':2550136832,'app_and_supervisor_bodies_changed':False,'reconstruction':'Every JSON change to original Git-retained cfc935 base is explicit and old-value guarded. Canonical overlay plan reconstructed byte-exact without a second9MB tracked/tmp copy.'}
 (HERE/'app-only-freeze.json').write_bytes(canonical(manifest));print(json.dumps(manifest),flush=True)
if __name__=='__main__':main()
