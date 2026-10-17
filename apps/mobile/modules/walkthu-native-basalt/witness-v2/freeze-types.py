#!/usr/bin/env python3
"""Types-only completion; preserve 51 actual authored results and all runtime bytes."""
import hashlib,json,pathlib
HERE=pathlib.Path(__file__).resolve().parent;MODULE=HERE.parent
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def pin(p):return {'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha(p)}
def main():
 prior=json.loads((HERE/'source-plan.json').read_text());inputs=prior['inputs'];changed=HERE/'viewer-fixtures.ts'
 old='export function authoredViewerCandidate(e:WitnessV2Emission):NativeWitnessV2Candidate{'
 new='export function authoredViewerCandidate(e:WitnessV2Emission):NativeWitnessV2Candidate&Readonly<{lineagePolicy:"rolling-four-mature-sets-v1"}>{'
 for path,meta in inputs.items():
  p=pathlib.Path(path)
  if p==changed:
   body=p.read_text();assert new in body and hashlib.sha256(body.replace(new,old).encode()).hexdigest()==meta['sha256'],'type-annotation-only-reversal'
  else:assert pin(p)==meta,('source-drift',path)
  inputs[path]=pin(p)
 runtime=pathlib.Path('/tmp/walkthu-native-basalt-android-host-external/79c0857a-bf6a-4a6e-97b5-a20d6f4293ab');receipt=runtime/'receipt.json';caller=pathlib.Path('/tmp/walkthu-native-basalt-owner-callers/4706cd97-763b-46a0-9e0d-ba5f470a90f3/caller-result.json');d=json.loads(receipt.read_text());assert d['status']=='failed'and d['source_final_held']and not d['remaining_owned']and all(d['group_absence'].values());assert [p['status']for p in d['phases']]==['passed','passed','failed'];assert all(p['exit_code']==0 for p in d['phases'][:2]);assert json.loads(caller.read_text())['actual_exit_code']==1
 for p in [receipt,caller,runtime/'new-witness-and-wire27.stdout',runtime/'actual-v2-session-and-selector24.stdout',pathlib.Path(__file__).resolve()]:inputs[str(p)]=pin(p)
 plan={**prior,'schema':'native-basalt-witness-v2-types-only-plan/v1','receipt_schema':'native-basalt-witness-v2-types-only-receipt/v1','counts':{'reused_actual_witness_wire_controls':27,'reused_actual_component_selector_controls':24,'reexecuted_authored_controls':0,'strict_type_scopes':2},'type_only_delta':{'file':str(changed),'old':old,'new':new,'proof':'exact reverse reconstruction to the actual 51-control source; no emitted runtime statement changes'},'commands':prior['commands'][2:],'inputs':inputs}
 data=(json.dumps(plan,indent=2,sort_keys=True)+'\n').encode();(HERE/'types-plan.json').write_bytes(data);print(json.dumps({'plan_sha256':hashlib.sha256(data).hexdigest(),'inputs':len(inputs),'counts':plan['counts']}))
if __name__=='__main__':main()
