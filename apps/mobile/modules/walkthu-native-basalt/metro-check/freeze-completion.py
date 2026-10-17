#!/usr/bin/env python3
"""Pin the unchanged actual source closure and write only an overlay plan plus reversible delta."""
import copy,hashlib,json,pathlib,subprocess
from importlib.util import spec_from_file_location,module_from_spec
HERE=pathlib.Path(__file__).resolve().parent
ROOT=pathlib.Path('/workspace/scratch/indoor-runtime')
def canonical(value):return (json.dumps(value,indent=2,sort_keys=True)+'\n').encode()
def pin(p):
 with p.open('rb')as stream:sha=hashlib.file_digest(stream,'sha256').hexdigest()
 return {'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha}
def diff(old,new,path=None):
 path=[]if path is None else path;ops=[]
 if isinstance(old,dict)and isinstance(new,dict):
  for k in sorted(old.keys()-new.keys()):ops.append({'op':'remove','path':path+[k],'old':old[k]})
  for k in sorted(new.keys()-old.keys()):ops.append({'op':'add','path':path+[k],'value':new[k]})
  for k in sorted(old.keys()&new.keys()):ops.extend(diff(old[k],new[k],path+[k]))
 elif old!=new:ops.append({'op':'replace','path':path,'old':old,'value':new})
 return ops

def main():
 base_path=HERE/'source-plan.json';base_bytes=base_path.read_bytes();base_sha=hashlib.sha256(base_bytes).hexdigest();assert base_sha=='cfc935fe7e1076eda1d84058f0082c21dc5b3bb30ab0a4f14761e671c6fda6f3';old=json.loads(base_bytes)
 for path,meta in old['inputs'].items():assert pin(pathlib.Path(path))==meta,('original-controlled-source-drift',path)
 original=(HERE/'run.py').read_text();derived=(HERE/'completion-run.py').read_text();proof=json.loads((HERE/'completion-runner-derivation.json').read_text());reversed_source=derived
 for edit in reversed(proof['edits']):assert reversed_source.count(edit['new'])==1;reversed_source=reversed_source.replace(edit['new'],edit['old'])
 assert reversed_source==original and hashlib.sha256(derived.encode()).hexdigest()==proof['derived_sha256']
 new=copy.deepcopy(old);new.update(schema='native-basalt-actual-current-app-completion-plan/v1',receipt_schema='native-basalt-actual-current-app-completion-receipt/v1',whole_cap_s=1000,work_cap_s=970,outer='Bash time -p; timeout --signal=TERM --kill-after=5s 995s',status='frozen-unrun-awaiting-resource-lease')
 new['failure_policy']='Normal nonzero/ordinary per-child cap failures remain failed but independent verification continues only after actual child exit/reap, fresh group/owner absence, full source re-verification and resource guards. Any source/resource/lifecycle/whole error aborts. Any failed child makes overall FAILED. Supervisor controls must pass before actual app checks.'
 new['base_plan_sha256']=base_sha;new['prior_failed_outer_duration_s']=209.02739048897638;new['prior_failed_full_mobile_cap_s']=100
 new['completion_scope']='Unchanged production app/native source and unchanged declared heap/resource caps. Separately declared300s ordinary fullmobile verification cap; no TS source fix claimed. Original100s failure remains failed. No app900RPC/5sinit/quality/queue/default change.'
 new['commands']=[{'label':'actual-independent-supervisor-controls3','cap_s':30,'abort_on_failure':True,'argv':['/workspace/scratch/rgbd-odometry-venv/bin/python','-B',str(HERE/'completion-runner-controls.py')]},*copy.deepcopy(old['commands'][1:]),{**copy.deepcopy(old['commands'][0]),'cap_s':300}]
 new['counts']['new_actual_supervisor_controls']=3
 new['completion_observed_git_head']=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
 extra=[base_path,HERE/'completion-run.py',HERE/'completion-runner-controls.py',HERE/'completion-runner-derivation.json',HERE/'derive-completion.py',pathlib.Path(__file__).resolve()]
 receipt=pathlib.Path('/workspace/scratch/native-basalt-current-app-closure-external/81d1d6ce-c064-4aec-a729-291c8c4bf492/receipt.json');r=json.loads(receipt.read_text());assert r['status']=='failed'and r['error']=='child-cap:actual-ROOT-full-mobile-types'and r['source_final_held']and not r['remaining_owned']and all(r['group_absence'].values());extra.extend([receipt,receipt.parent/'post-write-observation.json'])
 caller=pathlib.Path('/tmp/walkthu-native-basalt-owner-callers/535adcde-5565-4981-91bd-9cf469771405');c=json.loads((caller/'caller-result.json').read_text());assert c['actual_exit_code']==1 and c['outer_driver_elapsed_s']==new['prior_failed_outer_duration_s'];extra.extend([caller/'caller-result.json',caller/'outer.time'])
 for p in extra:new['inputs'][str(p)]=pin(p)
 data=canonical(new);sha=hashlib.sha256(data).hexdigest();delta={'schema':'native-basalt-closure-plan-exact-json-delta/v1','base_plan_sha256':base_sha,'new_plan_sha256':sha,'operations':diff(old,new)};delta_bytes=canonical(delta);delta_path=HERE/'completion-delta.json';delta_path.write_bytes(delta_bytes)
 spec=spec_from_file_location('closure_derive',HERE/'derive-completion.py');mod=module_from_spec(spec);spec.loader.exec_module(mod);assert mod.reconstruct(base_bytes,delta)==data
 out=pathlib.Path('/workspace/scratch/native-basalt-current-app-closure-external/plans')/sha;out.mkdir(parents=True,exist_ok=True);full_path=out/'completion-plan.json';full_path.write_bytes(data)
 manifest={'schema':'native-basalt-current-app-completion-freeze/v1','base_plan_path':str(base_path),'base_plan_sha256':base_sha,'delta_path':str(delta_path),'delta_sha256':hashlib.sha256(delta_bytes).hexdigest(),'full_plan_path':str(full_path),'full_plan_sha256':sha,'full_plan_bytes':len(data),'inputs':len(new['inputs']),'input_bytes':sum(m['bytes']for m in new['inputs'].values()),'counts':new['counts'],'commands':new['commands'],'whole_cap_s':1000,'work_cap_s':970,'owned_rss_bytes':new['owned_rss_bytes'],'physical_estimate_bytes':new['physical_estimate_bytes'],'proposed_minor_reserve_bytes':2550136832,'reconstruction':'Exact old-value-checked JSON edit application; every added/deleted/replaced field retained in Git delta. Canonical full plan is byte-for-byte reconstructible from Git base+delta. No second9MB tracked copy or tmp allocation.'}
 (HERE/'completion-freeze.json').write_bytes(canonical(manifest));print(json.dumps(manifest),flush=True)
if __name__=='__main__':main()
