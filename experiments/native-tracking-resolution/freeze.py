"""MIT. Source-only preparation; no imports, public sensor rows or runtime body hash."""
import hashlib
import json
from pathlib import Path

HERE=Path(__file__).resolve().parent
ROOT=HERE.parent.parent


def pin(path,role):
    path=Path(path);raw=path.read_bytes()
    return {'path':str(path),'realpath':str(path.resolve()),'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),'role':role}


def main():
    original=ROOT/'experiments/native-capture-envelope/plan.json'
    inherited=json.loads(original.read_text())
    selected={}
    def add(path,role):selected[str(path)]=pin(path,role)
    for file in sorted(HERE.iterdir()):
        if file.is_file() and file.name!='plan.json':add(file,'owned-resolution-budget-source')
    for relative in ['experiments/visual-features/tracker.js','experiments/visual-features/feature-observations.js','experiments/visual-features/package.json','experiments/visual-features/vendor/jsfeat-selected.cjs','experiments/visual-features/vendor/JSFEAT-LICENSE','experiments/visual-features/vendor/OPENCV-LK-NOTICE.txt','experiments/jsfeat-replenishment/tracker.mjs','experiments/jsfeat-device-profiles/frontend.mjs','experiments/jsfeat-device-profiles/producer.py','experiments/native-worker-vio/public-observer-check/producer.py','experiments/public-worker-vio/retirement.mjs']:
        add(ROOT/relative,'actual-transitive-import-or-license')
    for path in ['/workspace/scratch/indoor-basalt-provider-eligibility/packages/shared/src/indoor/basalt-provider-state.ts','/workspace/scratch/indoor-basalt-provider-eligibility/packages/shared/package.json']:
        add(Path(path),'actual-final65-tested-provider-leaf53b5e9e-or-package')
    value={'schema':'walkthu-native-tracking-resolution-plan-v1','status':'source-only-before-controls-or-new-public-outputs','execution_tree':str(HERE),'cells':{'current120x8':{'cap':[160,120],'square_output':120,'maximum_attempts':8},'current120x16':{'cap':[160,120],'square_output':120,'maximum_attempts':16},'prospective240x8':{'cap':[320,240],'square_output':240,'maximum_attempts':8},'prospective240x16':{'cap':[320,240],'square_output':240,'maximum_attempts':16}},'tracker':'byte-identical quota60; original max80 seed and gates unchanged','cases':{'nominal':201,'prefix':101,'empty':1,'frozen':2},'all_transactions':1220,'all_cases':16,'source_camera_prefix':401,'selected_source_indices':'0,2,...,400','selection_authority':'AUTHORED10Hz receipt envelope, not measured Android delivery or clock mapping','calibration_authority':'provided offline TUMVI DS/extrinsics; noninteger continuous-grid approximation with<=.5 sourcepixel residual; not phone calibration','source_pixel_conversion':'isotropic floor dimensions/center-nearest then uint16//256; no area averaging','configuration_authority':'exact3b4d22 original7 or one-slot7to15; inclusive8/16 attempts, no other change','public_body_reads_by_this_freeze':False,'runtime_body_rehash_by_this_freeze':False,'runtime_pin_origin':{'path':str(original),'sha256':hashlib.sha256(original.read_bytes()).hexdigest()},'native_sampler_reference':{k:v for k,v in inherited.items() if k in ['source_pixel_conversion','calibration_authority']},'runtime':inherited['runtime'],'sources':[selected[k]for k in sorted(selected)],'whole_cap_s':600,'execution_cap_s':570,'control_cap_s':120,'per_case_cap_s':{'nominal':150,'prefix':100,'empty':25,'frozen':25},'regular_file_cap_bytes':33554432,'whole_new_disk_cap_bytes':536870912,'disk_reserve_bytes':536870912,'current_case_disk_reservation_bytes':136314880,'raw_row_cap_bytes':1048576,'capture_abi_tape':True,'all_source_digest_equal':True,'same_resolution_input_and_frontend_digest_equal':True,'candidate_ground_truth_input':False,'native_qualified_positions':0,'source_software_support_gates':[30,30,.05,8,3],'live_latency_qualified':False,'toolclosure_limit':'selected existing tool/decoder files, not full ABI/OS/hardware closure'}
    target=HERE/'plan.json';target.write_text(json.dumps(value,indent=2)+'\n');print(hashlib.sha256(target.read_bytes()).hexdigest())


if __name__=='__main__':main()
