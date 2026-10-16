"""MIT. Target source/control/build method frozen before any target outputs."""
from pathlib import Path
import hashlib,json
HERE=Path(__file__).resolve().parent
BASE=HERE.parent
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def pin(p):p=Path(p);return{'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha(p)}
def main():
 old=json.loads((BASE/'lifecycle/plan.json').read_text());target=json.loads((HERE/'source-plan.json').read_text())
 sources=old['sources']+[pin(p)for p in sorted(HERE.iterdir())if p.is_file()and p.name!='plan.json']
 runtime={k:old['runtime'][k]for k in ['node','python','calibration','config','authoredReference']}
 inputs=[pin(p['path'])for p in target['selected_original_source_object_pins']]
 for expected,actual in zip(target['selected_original_source_object_pins'],inputs):
  if expected['sha256']!=actual['sha256']:raise ValueError('predeclared-original-target-source-changed')
 known={**old['known_sha256'],**{p['path']:p['sha256']for p in inputs}}
 value={'schema':'walkthu-original-basalt-wasi-frontend-v1','status':'source-before-target-controls-build-parity','sources':sources,'inputs':inputs,'runtime':runtime,'known_sha256':known,'commands':[u['command']for u in target['source_units']]+[target['link_command']],'original_sdk_verifier':old['original_sdk_verifier'],'SDK_namespace':'/workspace/scratch/basalt-wasm-external/toolchain/wasi-sdk-27.0-x86_64-linux','SDK_archive_sha256':'b7d4d944c88503e4f21d84af07ac293e3440b1b6210bfd7fe78e0afd92c23bc2','SDK_namespace_authority':'exhaustive original SDK archive verifier pre/post target compilation; no invented historical leaf prepin','new_target_tus':3,'reused_config_object':target['selected_original_source_object_pins'][-1],'new_backend_estimator_compile':False,'opencv_or_poppler_linked':False,'control_whole_s':120,'build_whole_s':600,'build_execution_s':570,'compile_caps_s':[300,60,90,60],'authored_actual_cap_s':90,'target_parity_packets':48,'native_reference_id_count_order_clock_exact':True,'translation_absolute_px_tolerance':0.0001,'linear_affine_absolute_tolerance':0.000001,'tolerances_frozen_before_outputs':True,'new_disk_cap_bytes':134217728,'file_cap_bytes':33554432,'reserve_bytes':536870912,'native_qualified':False,'GT_read':False}
 (HERE/'plan.json').write_text(json.dumps(value,indent=2)+'\n');print(sha(HERE/'plan.json'))
if __name__=='__main__':main()
