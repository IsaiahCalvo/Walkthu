#!/usr/bin/env python3
"""Freeze only targeted startup recovery controls and current ES2022 types."""
import hashlib,json,pathlib,re
HERE=pathlib.Path(__file__).resolve().parent;MODULE=HERE.parent
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def pin(p):return {'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha(p)}
def main():
 prior=json.loads((HERE/'types-plan.json').read_text());inputs=prior['inputs'];allowed={HERE/'capture.ts',HERE/'binding.ts',HERE/'tsconfig.json'}
 for path,meta in inputs.items():
  p=pathlib.Path(path)
  if p not in allowed:assert pin(p)==meta,('unrelated-source-drift',path)
  inputs[path]=pin(p)
 receipt=pathlib.Path('/tmp/walkthu-native-basalt-android-host-external/66d624a3-4880-453c-bb82-3bb7838e8d57/receipt.json');d=json.loads(receipt.read_text());assert d['status']=='passed'and d['source_pre_post_held']and d['source_final_held']and not d['remaining_owned']and all(d['group_absence'].values());assert all(p['exit_code']==0 for p in d['phases'])
 for p in [HERE/'startup.test.ts',HERE/'vitest.startup.config.ts',pathlib.Path(__file__).resolve(),receipt]:inputs[str(p)]=pin(p)
 assert len(re.findall(r'\bit\(',(HERE/'startup.test.ts').read_text()))==3
 node='/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node';deps='/workspace/scratch/indoor-runtime/node_modules'
 plan={**prior,'schema':'native-basalt-v2-startup-model-source-plan/v1','receipt_schema':'native-basalt-v2-startup-model-source-receipt/v1','whole_cap_s':120,'work_cap_s':100,'outer':'timeout --signal=TERM --kill-after=5s 115s; Bash time -p','counts':{'new_startup_controls':3,'strict_es2022_scopes':1,'reused_actual_51_controls':51,'reused_unchanged_es2017_scopes':1},'source_delta':'Only pre-attempt current-profile derivation unavailability waits; original raw clock checks remain fatal before derivation, complete current model/clock/pixel guard unchanged at admission, after-attempt model loss fatal with no reentry. Close/withdraw also closes a port before any session exists.','commands':[{'label':'actual-v2-startup3','cap_s':30,'argv':[node,'--max-old-space-size=384',deps+'/vitest/vitest.mjs','run','--config',str(HERE/'vitest.startup.config.ts')]},prior['commands'][0]],'inputs':inputs}
 data=(json.dumps(plan,sort_keys=True,indent=2)+'\n').encode();(HERE/'startup-plan.json').write_bytes(data);print(json.dumps({'plan_sha256':hashlib.sha256(data).hexdigest(),'inputs':len(inputs),'counts':plan['counts']}))
if __name__=='__main__':main()
