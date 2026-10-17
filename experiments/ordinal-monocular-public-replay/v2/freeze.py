"""Additive current34 source freeze only; immutable original inputs/projection retained."""
import hashlib,json,pathlib
H=pathlib.Path(__file__).resolve().parent;OLD=H.parent
sha=lambda b:hashlib.sha256(b).hexdigest()
def pin(p):
 p=pathlib.Path(p);b=p.read_bytes();return {'path':str(p),'realpath':str(p.resolve()),'bytes':len(b),'sha256':sha(b)}
base_bytes=(OLD/'plan.json').read_bytes();assert sha(base_bytes)=='36d043bcd6b3a89b502506b2c8d6840aea14864773beff93c1b96c97107cd9e0','old-public-plan-immutable'
base=json.loads(base_bytes);proof=json.loads((H/'derivation.json').read_text());assert len(proof['files'])==16
for item in proof['files']:
 b=(H/item['path']).read_bytes();assert sha(b)==item['derived_sha256'],'new-source-exact';text=b.decode()
 for edit in reversed(item['edits']):assert text.count(edit['after'])==1; text=text.replace(edit['after'],edit['before'])
 assert sha(text.encode())==item['original_sha256'],'reverse-current34'
 if 'original_public_path'in item:assert b==(H/item['original_public_path']).read_bytes(),'old-public-binding-preserved'
actual34=json.loads((H/'prerequisites/pnp34/summary.json').read_text());assert actual34['status']=='PASSED34-authored-only'and actual34['actual_tool_exit']==0 and actual34['actual_counts']['pass']==34 and actual34['actual_counts']['skipped']==0 and actual34['final_owned']==[]and actual34['known_groups_remaining']==[]and actual34['source_pre_held']and actual34['source_post_held']
old13=OLD/'controls/results/first';actual13=json.loads((old13/'tool-observation.json').read_text());assert actual13['actual_tool_exit']==0 and actual13['actual_controls']==13 and actual13['skipped']==0 and actual13['remaining_owned']==[]and actual13['original_public_source96_preserved']
processing=json.loads((OLD/'processing.json').read_text());processing.update(protocol='walkthu-provided-ds-go-ordinal-processing/v2-current34',admission_derivation_sha256=pin(H/'derivation.json')['sha256'],backend_source_commit=proof['source_commit'],backend_protocol='walkthu-ordinal-fixed-map-session/v2-rank-preflight',driver_sha256=pin(H/'driver.mjs')['sha256'],adapter_sha256=pin(H/'adapter.mjs')['sha256'])
processing_sha=sha((json.dumps(processing,sort_keys=True,separators=(',',':'))+'\n').encode());(H/'processing.json').write_text(json.dumps(processing,indent=2,sort_keys=True)+'\n')
source_inputs=list(base['source_inputs'])+[pin(OLD/'plan.json'),pin(OLD/'processing.json')]
for p in sorted(H.rglob('*')):
 if p.is_file()and p.name!='plan.json'and'__pycache__'not in p.parts and'results'not in p.parts:source_inputs.append(pin(p))
source_inputs += [pin(old13/name)for name in ['tool-observation.json','receipt.json','actual-counts.json','caller-result.json']]
# De-duplicate logical paths while preserving EXACT file identities.
source_inputs=list({item['path']:item for item in source_inputs}.values())
plan={**base,'schema':'walkthu-ordinal-monocular-public-replay-plan/v2-current34','source_inputs':source_inputs,'processing_sha256':processing_sha,'public_backend_path':str(H/'backend/ordinal-monocular-tracking-v2/tracker.mjs'),'actual_old13_projection_adapter_inverse_controls':{'source_commit':'e4f7e519','tool':pin(old13/'tool-observation.json'),'scope':'original13sourcecontrols only, no current34/public-data qualification'},'actual_current34_controls':{'proof_commit':'07bc2f44','summary':pin(H/'prerequisites/pnp34/summary.json'),'scope':'authored34controls only, no independentPnP11reference or public-data qualification'},'backend_source_commit':proof['source_commit'],'preserved_old_public_source_commit':'96c33b59','preserved_old_public_plan_sha256':sha(base_bytes),'prerequisites':{'actual_bootstrap_comparison_bound_by_current34':actual34['prerequisites'],'actual_fixed_map_pnp34_controls':pin(H/'prerequisites/pnp34/summary.json'),'prior_authored_public_projection13_controls':pin(old13/'tool-observation.json'),'independent_fixed_map_pnp_11_reference':None,'current_public_v2_binding_controls':None,'root_reviewed_owner_supervisor':None,'root_execution_lease':None},'runtime_admission':None,'prospective_current_binding_controls':{'copied_original_adapter_cases':8,'new_current_inverse_source_negative_budget_cases':3,'total':11,'status':'UNRUN','projection4_reexecuted':False,'34_PnP_reexecuted':False}}
for field in ['frames','cases','calibration','camera_csv','virtual_K','pixel_transform_id','transactions']:assert plan[field]==base[field],'immutable-original-inputs'
raw=(json.dumps(plan,indent=2,sort_keys=True)+'\n').encode();(H/'plan.json').write_bytes(raw)
print(json.dumps({'plan_sha256':sha(raw),'source_inputs':len(source_inputs),'frames_preserved':len(plan['frames']),'transactions':185,'new_processing_sha256':processing_sha,'runtime_and_reference_held':True,'numerical_execution':False}))
