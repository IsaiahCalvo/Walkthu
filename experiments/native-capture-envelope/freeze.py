"""MIT source-only freeze; existing opaque runtime pins reused, not re-attested."""
import hashlib
import json
from pathlib import Path

HERE=Path(__file__).resolve().parent
ROOT=HERE.parent.parent
UPSTREAM=Path('/workspace/scratch/indoor-jsfeat-long-walk/experiments/jsfeat-replenishment-quota')


def pin(path,role):
    path=Path(path);raw=path.read_bytes()
    return {'path':str(path),'realpath':str(path.resolve()),'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),'role':role}


def main():
    inherited=json.loads((UPSTREAM/'long-plan.json').read_text())
    proof=json.loads((HERE/'upstream-copies.json').read_text())
    for name,digest in proof['files_sha256'].items():
        if hashlib.sha256((UPSTREAM/name).read_bytes()).hexdigest()!=digest:raise ValueError('original-frozen-source-changed')
    selected={}
    def add(path,role):selected[str(path)]=pin(path,role)
    for file in sorted(HERE.iterdir()):
        if file.is_file()and file.name!='plan.json':add(file,'owned-native-envelope-source')
    for relative in ['experiments/visual-features/tracker.js','experiments/visual-features/feature-observations.js','experiments/visual-features/package.json','experiments/visual-features/vendor/jsfeat-selected.cjs','experiments/visual-features/vendor/JSFEAT-LICENSE','experiments/visual-features/vendor/OPENCV-LK-NOTICE.txt','experiments/jsfeat-replenishment/tracker.mjs','experiments/jsfeat-device-profiles/frontend.mjs','experiments/jsfeat-device-profiles/producer.py','experiments/native-worker-vio/public-observer-check/producer.py','experiments/public-worker-vio/retirement.mjs']:
        add(ROOT/relative,'actual-transitive-import-or-license')
    add(Path('/workspace/scratch/indoor-basalt-provider-eligibility/packages/shared/src/indoor/basalt-provider-state.ts'),'actual-final65-tested-provider-leaf53b5e9e')
    add(Path('/workspace/scratch/indoor-basalt-provider-eligibility/packages/shared/package.json'),'actual-provider-package-context')
    native=Path('/workspace/scratch/indoor-runtime/apps/mobile/modules/walkthu-indoor-capture/android/src/main/java/expo/modules/walkthuindoorcapture/CaptureContracts.kt')
    add(native,'read-only-native-sampling-source-reference')
    add(Path('/workspace/scratch/indoor-runtime/apps/mobile/src/features/capture/indoor-capture-controller.ts'),'read-only-controller100ms-receipt-gate-reference')
    value={'schema':'walkthu-native-envelope-plan-v1','status':'Frozen before authored controls or new public outputs','execution_tree':str(HERE),'methods':['baseline','quota60'],'cases':{'nominal':301,'prefix':151,'empty':1,'frozen':2},'all_transactions':910,'source_camera_prefix':601,'selected_source_indices':'0,2,...,600','selection_authority':'AUTHORED10Hz receipt-envelope, NOT measured Android delivery or camera/IMU mapping','calibration_authority':'provided offline TUMVI DS/extrinsics; noninteger120/512 nominal continuous-grid approximation; no phone calibration','source_pixel_conversion':'exact native floor-nearest512fullsquare->120square then integeruint16//256; no INTER_AREA','public_body_reads_by_this_freeze':False,'runtime_body_rehash_by_this_freeze':False,'runtime_pin_origin':{'path':str(UPSTREAM/'long-plan.json'),'sha256':hashlib.sha256((UPSTREAM/'long-plan.json').read_bytes()).hexdigest()},'runtime':inherited['runtime'],'sources':[selected[k]for k in sorted(selected)],'whole_cap_s':300,'execution_cap_s':280,'control_cap_s':120,'regular_file_cap_bytes':33554432,'whole_new_disk_cap_bytes':134217728,'disk_reserve_bytes':536870912,'raw_row_cap_bytes':1048576,'candidate_ground_truth_input':False,'native_qualified_positions':0,'source_software_support_gates':[30,30,.05,8,3],'config':'UNCHANGED3b4d22: vio_max_iterations7 means up to8 source loop iterations; no16-iteration factor','live_latency_qualified':False,'toolclosure_limit':'selected existing tool/decoder files; not full ABI/OS/hardware closure'}
    target=HERE/'plan.json';target.write_text(json.dumps(value,indent=2)+'\n');print(hashlib.sha256(target.read_bytes()).hexdigest())


if __name__=='__main__':main()
