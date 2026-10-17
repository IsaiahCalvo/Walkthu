"""MIT. Existing SHA metadata + source bytes only; no PNG bodies or numeric imports."""
import hashlib
import json
from pathlib import Path

H=Path(__file__).resolve().parent
P=H.parent
R=H/'runtime'
ROOT=Path('/workspace/scratch/indoor-runtime')

def sha(body):
    return hashlib.sha256(body).hexdigest()

def pin(path):
    path=Path(path).resolve()
    body=path.read_bytes()
    return {'path':str(path),'realpath':str(path.resolve()),'bytes':len(body),'sha256':sha(body)}

def write(path,value):
    body=(json.dumps(value,sort_keys=True,indent=2)+'\n').encode()
    path.write_bytes(body)
    return sha(body)

def metadata_existing(item):
    path=Path(item['path'])
    assert path.is_file() and path.stat().st_size==item['bytes'] and str(path.resolve())==item['realpath']
    return {key:item[key] for key in ['realpath','bytes','sha256']}

def main():
    base_raw=(P/'plan.json').read_bytes()
    assert sha(base_raw)=='723054167c6538897b04dcfa767e5cdc18c4326797c21d8c641cfae517782aa0'
    original=json.loads(base_raw)
    coverage=json.loads((H/'source-coverage.json').read_text())
    assert coverage['missing_or_changed_metadata']==[] and len(coverage['frames'])==601
    for item in coverage['frames']:
        metadata_existing(item)
    oldproof=P/'runtime/results/actual-v1'
    inventory=json.loads((oldproof/'external-inventory.json').read_text())
    old={Path(x['path']).name:x for x in inventory['files'] if '/c15c5c77-70d6-4c1d-acde-86976c3b5969/' in x['path']}
    baseline={'schema':'provided-streaming320-long601-actual185-baseline/v1',
              'plan':old['runtime-input-plan.json'],'summary':old['summary.json'],
              'raw':{name:old[name+'.jsonl'] for name in ['empty','frozen','prefix','nominal']},
              'receipt':pin(oldproof/'receipt.json'),'tool':pin(oldproof/'tool-observation.json')}
    for item in [baseline['plan'],baseline['summary']]+list(baseline['raw'].values()):
        path=Path(item['path']);assert path.stat().st_size==item['bytes']
        item['realpath']=str(path.resolve())
    write(H/'baseline-input-seals.json',baseline)
    implementation=[pin(H/name) for name in ['producer.py','driver.mjs','adapter.mjs','derivation.json']]
    processing={'schema':'provided-streaming320-long601-count-only-processing/v1',
                'original_processing_sha256':original['processing_sha256'],
                'original_pixel_transform_id':original['pixel_transform_id'],
                'resolution':[320,240],'same_projection_quantization_tracker_backend_and_thresholds':True,
                'changed_scope':'fixed601/301 research cohort, fresh owner labels and40MiB durable case bound only',
                'implementation':implementation,'calibration_sha256':original['calibration']['sha256'],
                'pixel_or_numerical_math_changed':False,'hardware_or_capture_authority':False}
    processing_sha=write(H/'processing.json',processing)
    plan=dict(original)
    plan.update(schema='provided-streaming320-long601-base-plan/v1',
                cases=[{'name':c['name'],'count':c['count'],'fresh_world':True,'source_indices':'0..'+str(c['count']-1)} for c in coverage['cases']],
                transactions=905,frames=coverage['frames'],producer_path=str(H/'producer.py'),
                source_selection='FIRST601 chronological cam0 + fresh FIRST301 prefix, no initial-stationary skip',
                inherited_frontend_metadata_scope='Copied original preparation fields frontend_controls/frontend_runtime_admission/streaming_controls28_proof/streaming_backend_source are historical unrun-plan metadata only; actual18/28/binding12/185 evidence must be qualified independently before new runtime',
                public_backend_path=original['public_backend_path'],processing_sha256=processing_sha,
                future_resource_proposal={'cpu':3,'node_old_space_mib':192,'physical_estimate_bytes':1073741824,
                 'owned_sampled_rss_bytes':805306368,'whole_s':360,'work_s':330,'replay_s':270,
                 'output_total_bytes':67108864,'row_bytes':65536,'case_bytes':41943040,
                 'watch_s':.5,'conservative_shared_cap_bytes':16106127360,
                 'tmp_floor_bytes':536870912,'workspace_floor_bytes':134217728,'resource_reservation_or_quota':False})
    plan['source_inputs']=original['source_inputs']+implementation+[pin(H/'processing.json')]
    plan['long601_controls_completed_proof']=None
    plan['old185_completed_proof']=pin(oldproof/'tool-observation.json')
    plan['runtime_admission']=None
    plan['prerequisites']={key:None for key in ['genuine_long601_source_controls','genuine_previous_streaming185','root_runtime_lease_external']}
    base_sha=write(H/'plan.json',plan)
    # Pure-control transitive scope: no image body/DSO import, no tracker/backend evaluation.
    selected=[H/'source-controls.py',H/'comparison.test.mjs',H/'comparison.mjs',P/'normalize.mjs',
              H/'derivation.json',H/'source-coverage.json',H/'plan.json',P/'plan.json',
              H/'producer.py',H/'adapter.mjs',H/'driver.mjs',H/'controls-counts.py',
              R/'commands.py',R/'commands-derivation.json',P/'runtime/commands.py',
              P.parent/'resolution320/producer.py',P/'adapter.mjs',P/'driver.mjs',
              ROOT/'apps/mobile/modules/walkthu-native-basalt/android/v2-check/run.py',
              ROOT/'apps/mobile/modules/walkthu-native-basalt/android/v2-check/verification.py']
    tools=original['tools'];python=original['python'];node=tools['node']['path']
    for item in tools.values():
        metadata_existing(item)
        selected.append(Path(item['path']))
    selected.extend(path for path in H.rglob('*') if path.is_file() and path.name not in ['plan.json','source-controls-plan.json'] and 'results' not in path.parts)
    tool_metadata={str(Path(item['path']).resolve()):item for item in tools.values()}
    control_inputs={}
    for path in selected:
        key=str(path.resolve())
        if key in tool_metadata:
            control_inputs[key]=metadata_existing(tool_metadata[key])
        else:
            item=pin(path)
            control_inputs[key]={field:item[field] for field in ['realpath','bytes','sha256']}
    control={'schema':'provided-streaming320-long601-source7-owned-plan/v1','receipt_schema':'provided-streaming320-long601-source7-owned/v1',
             'status':'source-prepared-runtime-held','root_execution_lease':None,'cpu':3,
             'whole_cap_s':120,'work_cap_s':100,'owned_rss_bytes':536870912,'physical_estimate_bytes':536870912,
             'output_cap_bytes':8388608,'module_root':str(H),'build_config_fields':[],
             'provided_image_decode_GT_or_geometry_executed':False,'actual_controls_expected':7,
             'complete_OS_stdlib_DSO_attestation':None,'anticipated_minor_reserve_bytes':1879048192,
             'commands':[
              {'label':'comparison4','cap_s':45,'argv':[node,'--max-old-space-size=64','--test','--test-concurrency=1',str(H/'comparison.test.mjs')]},
              {'label':'source3','cap_s':15,'argv':[python,'-B',str(H/'source-controls.py')]},
              {'label':'actual7counts','cap_s':10,'argv':[python,'-B',str(H/'controls-counts.py'),'{OUT}']}],
             'inputs':dict(sorted(control_inputs.items()))}
    control_sha=write(H/'source-controls-plan.json',control)
    previous=json.loads((P/'runtime/plan.json').read_text())
    assert previous['base_plan_sha256']=='723054167c6538897b04dcfa767e5cdc18c4326797c21d8c641cfae517782aa0'
    inputs=dict(previous['inputs'])
    for item in coverage['frames']:
        inputs[item['path']]=metadata_existing(item)
    for item in [baseline['plan'],baseline['summary'],baseline['receipt'],baseline['tool']]+list(baseline['raw'].values()):
        inputs[item['path']]=metadata_existing(item)
    for path in sorted(H.rglob('*')):
        if path.is_file() and path not in [R/'plan.json'] and 'results' not in path.parts:
            item=pin(path);inputs[item['path']]={key:item[key] for key in ['realpath','bytes','sha256']}
    runtime={'schema':'provided-streaming320-long601-real905-owned-plan/v1','receipt_schema':'provided-streaming320-long601-real905-owned/v1',
             'status':'source-prepared-runtime-held','root_execution_lease':None,
             'new_source7_completed_proof':None,'cpu':3,'whole_cap_s':360,'work_cap_s':330,
             'owned_rss_bytes':805306368,'physical_estimate_bytes':1073741824,'output_cap_bytes':67108864,
             'module_root':str(H),'build_config_fields':[],'transactions':905,'fixed_cases':plan['cases'],
             'base_plan_sha256':base_sha,'source_controls_plan_sha256':control_sha,
             'old185_result_preserved':True,'new301_prefix_and_old121_61_full_records_equal_required':True,
             'runtime_scope':'real provided-camera streaming geometry in arbitrary camera gauge; no acquisition or walking truth',
             'anticipated_minor_reserve_bytes':1879048192,'complete_OS_stdlib_DSO_attestation':None,
             'commands':[
              {'label':'entrySyntax8','cap_s':10,'argv':[python,'-B',str(R/'syntax.py'),'{OUT}']},
              {'label':'prerequisites7','cap_s':15,'argv':[python,'-B',str(R/'commands.py'),'admission','{OUT}']},
              {'label':'streaming905','cap_s':270,'argv':[python,'-B',str(R/'commands.py'),'replay','{OUT}']},
              {'label':'actual905counts','cap_s':15,'argv':[python,'-B',str(R/'commands.py'),'denominators','{OUT}']},
              {'label':'old185equality','cap_s':10,'argv':[node,'--max-old-space-size=192',str(H/'compare-saved.mjs'),'{OUT}',str(H/'baseline-input-seals.json'),'{OUT}/runtime-input-plan.json']}],
             'inputs':dict(sorted(inputs.items()))}
    runtime_sha=write(R/'plan.json',runtime)
    print(json.dumps({'source_controls_plan_sha256':control_sha,'source_controls_pins':len(control_inputs),
                      'runtime_plan_sha256':runtime_sha,'runtime_pins':len(inputs),'base_plan_sha256':base_sha,
                      'processing_sha256':processing_sha,'transactions':905,'controls_UNRUN':7,
                      'runtime_HELD':True,'provided_image_or_geometry_execution':False}))

if __name__=='__main__':
    main()
