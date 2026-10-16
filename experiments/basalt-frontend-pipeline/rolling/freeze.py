"""MIT. Only hash sealed complete evidence; no new policy/candidate evaluation."""
from pathlib import Path
import json,hashlib
HERE=Path(__file__).resolve().parent
BASE=HERE.parent
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def pin(p):p=Path(p);return{'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha(p)}
def main():
 old=json.loads((BASE/'lifecycle/runtime-plan.json').read_text());pub=BASE/'lifecycle/results/public';receipt=json.loads((pub/'receipt.json').read_text());inventory=json.loads((pub/'external-inventory.json').read_text());known={p['path']:p for p in inventory}
 if receipt['status']!='completed-offline-comparison' or not receipt['final_source_unchanged']:raise ValueError('complete-sealed-context')
 cases=[];inputs=[]
 for name,c in receipt['cases'].items():
  method,control=name.split('-');folder=Path(c['command'][-2]);files={}
  for n in ['raw.jsonl','abi-tape.jsonl','provided-calibration.json','provided-config.json','summary.json']:
   p=folder/n;v=pin(p)
   if v['sha256']!=known[str(p)]['sha256']or v['bytes']!=known[str(p)]['bytes']:raise ValueError('sealed-input-changed')
   inputs.append(v);files[n]=v
  cases.append({'name':name,'method':method,'control':control,'count':c['expected'],'raw':files['raw.jsonl']['path'],'tape':files['abi-tape.jsonl']['path'],'calibration_sha256':files['provided-calibration.json']['sha256'],'config_sha256':files['provided-config.json']['sha256']})
 sources=[pin(p)for p in sorted(HERE.iterdir())if p.is_file()and p.name!='plan.json']
 sources += [pin(p)for p in [BASE/'lifecycle/prepare.py',BASE/'run.py',pub/'receipt.json',pub/'publication.json',pub/'external-inventory.json',Path('/workspace/scratch/indoor-basalt-provider-eligibility/packages/shared/src/indoor/basalt-provider-state.test.ts')]]
 value={'schema':'walkthu-rolling-four-mature-sets-leaf-v1','policy':'rolling-four-mature-sets-v1','source_run_id':receipt['id'],'all_cases':8,'all_rows':610,'whole_cap_s':120,'child_cap_s':100,'sources':sources,'inputs':inputs,'module_sha256':old['runtime']['module']['sha256'],'runtime':{k:old['runtime'][k]for k in ['node','python','module','host']},'cases':cases,'numerical_execution':False,'ground_truth_read':False,'native_qualified':False}
 (HERE/'plan.json').write_text(json.dumps(value,indent=2)+'\n');print(sha(HERE/'plan.json'))
if __name__=='__main__':main()
