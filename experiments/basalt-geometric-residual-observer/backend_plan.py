"""MIT. Exact fresh-output commands; no compiler/SDK/object execution on import."""
import hashlib
import json
from pathlib import Path
HERE=Path(__file__).resolve().parent
LEGACY=HERE.parent/'basalt-incremental-support'
LEGACY_PLAN_SHA='08c59dc76409706208ac1612e911abfcf4d2eb1a1b9c9012b6752e8b8aaec404'
OLD_PORT=Path('/workspace/scratch/basalt-incremental-support-external/port')
OLD_BUILD=OLD_PORT.parent/'build'
DEFAULT_OUTPUT=Path('/workspace/scratch/basalt-geometric-residual-observer-external/backend-v1')


def plan(output=DEFAULT_OUTPUT):
    output=Path(output).absolute(); port=output/'port'; build=output/'build'
    raw=(LEGACY/'results/build-plan.json').read_bytes()
    if hashlib.sha256(raw).hexdigest()!=LEGACY_PLAN_SHA: raise ValueError('Original build declarations changed')
    old=json.loads(raw); by_name={j['name']:j for j in old['jobs']}
    def remap(value):
        for name in ('sqrt_keypoint_vio.cpp','reactor.cpp'):
            if value==str(OLD_PORT/name): return str(port/name)
        return value.replace(str(OLD_BUILD)+'/',str(build)+'/')
    jobs=[]
    for target in ('native','wasm'):
        names=['estimator','bridge','residual-bridge','reactor']+(['harness'] if target=='native' else [])+['link']
        for name in names:
            original=by_name[target+'-'+('bridge' if name=='residual-bridge' else name)]
            command=[remap(v) for v in original['command']]
            command.insert(1,'-I'+str(port))
            label=target+'-'+name
            if name=='residual-bridge':
                command[command.index('-c')+1]=str(port/'residual_bridge.cpp')
                command[command.index('-o')+1]=str(build/(label+'.o'))
            if name=='link':
                command.append(str(build/(target+'-residual-bridge.o')))
                cap=30
            else:
                command.extend(['-MD','-MF',str(build/(label+'.d'))])
                cap=240 if label=='native-estimator' else 450 if label=='wasm-estimator' else 60
            jobs.append({'name':label,'command':command,'inclusive_cap_s':cap})
    inputs={**old['external_inputs_sha256'],**old['cached_link_objects_sha256']}
    for path,digest in json.loads((HERE/'dependency-license-pins.json').read_bytes())['files_sha256'].items():
        if path in inputs and inputs[path]!=digest:raise ValueError('Conflicting source license declaration')
        inputs[path]=digest
    # These original declarations remain facts about the old build. Current
    # bytes of every declared input are verified before and after fresh jobs.
    return {'schema':'walkthu-geometric-residual-backend-plan-v1','status':'prepared; not executed',
        'output':str(output),'build_budget_s':900,'final_hash_cleanup_reserve_s':60,
        'serial_compilers':True,'native_and_wasm_optimization':'original O1 flags unchanged',
        'legacy_plan_sha256':LEGACY_PLAN_SHA,'jobs':jobs,'legacy_external_inputs_sha256':inputs,
        'legacy_actual_headers_receipt':str(LEGACY/'results/actual-headers-f659e80b288c4f629aec472b295bc35b.json'),
        'legacy_actual_headers_sha256':'0628e537a2a17ced4ef3da5195f5b83b4d364c19b37da538079cd7251485799b',
        'original_native_archive_member_declarations':old['native_original_archive_member_sha256'],
        'original_unaffected_header_exclusion_proofs':old['unaffected_dependency_proofs'],
        'SDK_expected':old['expected_SDK_tool'],
        'native_compiler_expected_sha256':'6b3696e4dcb85e1c949c732a02befa50e3983ecf94ce7e8e58d9d503b954b79d',
        'new_source_preparation_receipt_sha256':hashlib.sha256((HERE/'results/preparation.json').read_bytes()).hexdigest(),
        'calibration_config_processing_binding':'unknown by default; future runtime caller must verify actual files before any complete binding',
        'numerical_or_sensor_or_pose_or_reference_rows':False,'existing_cache_or_canonical_outputs_mutated':False,
        'fresh_artifact_audit_and_runtime_required':True}


if __name__=='__main__':
    print(json.dumps(plan(),indent=2))
