#!/usr/bin/env python3
"""Freeze targeted throwing-consumer lifetime controls; no native/library execution."""
import hashlib,json,pathlib,re
HERE=pathlib.Path(__file__).resolve().parent;MODULE=HERE.parent
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def pin(p):return {'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha(p)}
def main():
 prior=json.loads((HERE/'startup-plan.json').read_text());inputs=prior['inputs'];allowed=HERE/'useNativeWitnessV2Source.tsx'
 for path,meta in inputs.items():
  p=pathlib.Path(path)
  if p!=allowed:assert pin(p)==meta,('unrelated-source-drift',path)
  inputs[path]=pin(p)
 receipt=pathlib.Path('/tmp/walkthu-native-basalt-android-host-external/6ac356a4-c803-49b9-87d3-259f81d78768/receipt.json');d=json.loads(receipt.read_text());assert d['status']=='passed'and d['source_pre_post_held']and d['source_final_held']and not d['remaining_owned']and all(d['group_absence'].values());assert all(p['exit_code']==0 for p in d['phases'])
 for p in [HERE/'hook-cleanup.test.tsx',HERE/'vitest.cleanup.config.ts',pathlib.Path(__file__).resolve(),receipt]:inputs[str(p)]=pin(p)
 assert len(re.findall(r'\bit\(',(HERE/'hook-cleanup.test.tsx').read_text()))==3
 node='/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node';deps='/workspace/scratch/indoor-runtime/node_modules'
 plan={**prior,'schema':'native-basalt-v2-consumer-cleanup-source-plan/v1','receipt_schema':'native-basalt-v2-consumer-cleanup-source-receipt/v1','counts':{'new_throwing_consumer_cleanup_controls':3,'strict_es2022_scopes':1,'reused_actual_51_controls':51,'reused_actual_startup_controls':3,'reused_unchanged_es2017_scopes':1},'source_delta':'Exact-source close starts before optional presentation withdrawal; consumer exceptions cannot skip cancellation/cleanup, native receipts unchanged. No model/geometry/solver/gate/clock/cap changes.','commands':[{'label':'actual-v2-consumer-cleanup3','cap_s':30,'argv':[node,'--max-old-space-size=384',deps+'/vitest/vitest.mjs','run','--config',str(HERE/'vitest.cleanup.config.ts')]},prior['commands'][1]],'inputs':inputs}
 data=(json.dumps(plan,indent=2,sort_keys=True)+'\n').encode();(HERE/'cleanup-plan.json').write_bytes(data);print(json.dumps({'plan_sha256':hashlib.sha256(data).hexdigest(),'inputs':len(inputs),'counts':plan['counts']}))
if __name__=='__main__':main()
