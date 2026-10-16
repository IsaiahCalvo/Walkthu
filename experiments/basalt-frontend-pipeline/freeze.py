"""MIT source freeze: existing opaque native closure reused; no public/target execution."""
import hashlib,json,os
from pathlib import Path
HERE=Path(__file__).resolve().parent
ROOT=HERE.parent.parent
CACHE=Path('/workspace/scratch/basalt-runtime-external')
OLD=ROOT/'experiments/basalt-browser-frontend'
EXTERNAL=Path('/workspace/scratch/basalt-browser-frontend-external')

def main():
    metadata=[OLD/'native-freeze.json',OLD/'continuation-freeze.json',OLD/'results/postbuild-artifacts.json',Path('/workspace/scratch/indoor-basalt-public-replay/experiments/basalt-public-replay/runtime-freeze.json')]
    native=json.loads(metadata[0].read_text());continued=json.loads(metadata[1].read_text());actual=json.loads(metadata[2].read_text());public=json.loads(metadata[3].read_text())
    closure={**public['files_sha256'],**native['files_sha256'],**continued['additional_inputs_sha256'],**actual['actual_current_dependencies_sha256']}
    # Canonical aliases are metadata, not a fresh body rehash. Actual bytes are
    # checked before/after compilation and actual discovered dependencies must fit.
    for path,digest in list(closure.items()):
        canonical=str(Path(path).resolve())
        if canonical in closure and closure[canonical]!=digest:raise ValueError('conflicting-canonical-closure')
        closure[canonical]=digest
    def pin(path,role):
        path=Path(path);data=path.read_bytes();return {'path':str(path),'realpath':str(path.resolve()),'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),'role':role}
    sources=[]
    for p in sorted(HERE.iterdir()):
        if p.is_file()and p.name!='plan.json':sources.append(pin(p,'owned-native-pipeline-source'))
    for p in metadata:sources.append(pin(p,'inherited-actual-native-source-object-runtime-closure-metadata'))
    for relative in ['experiments/visual-features/tracker.js','experiments/visual-features/feature-observations.js','experiments/visual-features/package.json','experiments/visual-features/vendor/jsfeat-selected.cjs','experiments/visual-features/vendor/JSFEAT-LICENSE','experiments/visual-features/vendor/OPENCV-LK-NOTICE.txt','experiments/jsfeat-device-profiles/frontend.mjs','experiments/jsfeat-device-profiles/producer.py','experiments/native-worker-vio/public-observer-check/producer.py','experiments/public-worker-vio/retirement.mjs','experiments/basalt-runtime/authored/common.h']:
        sources.append(pin(ROOT/relative,'actual-transitive-import-or-compiled-local-header'))
    for path in ['/workspace/scratch/indoor-basalt-provider-eligibility/packages/shared/src/indoor/basalt-provider-state.ts','/workspace/scratch/indoor-basalt-provider-eligibility/packages/shared/package.json']:
        sources.append(pin(path,'actual-final65-tested-provider'))
    runtime=json.loads((ROOT/'experiments/native-tracking-resolution/plan.json').read_text())['runtime']
    runtime['authoredReference']={'path':str(EXTERNAL/'admitted-native-runs/bfb866ed4e584414991efff5661ce384/frontend_scalar-default.bin'),'realpath':str(EXTERNAL/'admitted-native-runs/bfb866ed4e584414991efff5661ce384/frontend_scalar-default.bin'),'bytes':48992,'sha256':'a559e9445df6c630c4cc791386d5ede6cad59be894c9332324345d47ba817a41'}
    compiler='/usr/bin/x86_64-linux-gnu-g++-14'
    includes=[EXTERNAL/'port/include',EXTERNAL/'detector-port',CACHE/'source/include',CACHE/'headers/include']+[CACHE/'deps'/part for part in ['eigen-extracted/eigen-5.0.1','sophus-extracted/Sophus-1.24.6','cereal-extracted/cereal-1.3.2/include','json-extracted/json-3.11.3/include','fmt-extracted/fmt-11.1.4/include','magic_enum-extracted/magic_enum-0.9.7/include','tbb-extracted/oneTBB-2022.0.0/include']]+[Path('/workspace/scratch/basalt-public-replay-external/native-prefix/usr/include/opencv4'),Path('/workspace/scratch/basalt-public-replay-external/native-prefix/usr/include')]
    objects=[EXTERNAL/'native-build/CMakeFiles/scalar_fast.dir/workspace/scratch/basalt-browser-frontend-external/detector-port/opencv_fast_scalar.cpp.o',EXTERNAL/'native-build/CMakeFiles/frontend_scalar.dir/workspace/scratch/basalt-browser-frontend-external/detector-port/basalt_detect_entry.cpp.o']
    libraries=[CACHE/'authored-build/backend/libbasalt_headless_subset.a',CACHE/'authored-build/fmt/libfmt.a',CACHE/'authored-build/gnu_14.2_cxx17_64_release/libtbb.so',Path('/workspace/scratch/basalt-public-replay-external/native-prefix/usr/lib/x86_64-linux-gnu/libopengv.so'),Path('/usr/lib/x86_64-linux-gnu/libopencv_core.so.4.10.0'),Path('/usr/lib/x86_64-linux-gnu/libopencv_imgproc.so.4.10.0'),Path('/usr/lib/x86_64-linux-gnu/libopencv_features2d.so.4.10.0')]
    for path in [Path(compiler),*objects,*libraries,EXTERNAL/'port/include/basalt/optical_flow/frame_to_frame_optical_flow.h']:
        if str(path)not in closure and str(path.resolve())not in closure:raise ValueError('missing-known-original-compile-input:'+str(path))
    command=[compiler,'-DBASALT_INSTANTIATIONS_DOUBLE','-DEIGEN_DONT_PARALLELIZE','-DWALKTHU_DIRECT_FRONTEND']+['-I'+str(p)for p in includes]+['-O1','-DNDEBUG','-std=gnu++17','-MD','-MF','@DEPFILE@','-o','@OBJECT@','-c',str(HERE/'frontend.cpp')]
    link=[compiler,'-O1','-DNDEBUG','@OBJECT@']+list(map(str,objects))+['-o','@BINARY@']+list(map(str,libraries))+['-Wl,-rpath,'+str(CACHE/'authored-build/gnu_14.2_cxx17_64_release')+':/workspace/scratch/basalt-public-replay-external/native-prefix/usr/lib/x86_64-linux-gnu']
    value={'schema':'walkthu-basalt-frontend-pipeline-plan-v1','status':'source-before-controls-build-or-public-execution','execution_tree':str(HERE),'methods':['jsfeat','basalt'],'counts':{'nominal':201,'prefix':101,'empty':1,'frozen':2},'all_cases':8,'all_transactions':610,'source_camera_prefix':201,'source_cadence':'original source20Hz; no Android/live delivery claim','resolution':[320,240],'photometry':'uint16 INTER_AREA float64 then floor/256 gray8; native exact gray8*256','calibration':'providedDS pixel-center anisotropic map from512square; no TUMconstants in app','optimizer_maximum_attempts':16,'configuration':'single-slot original7to15, allotherbytesunchanged','feature_support_gates':[30,30,.05,8,3],'raw_id_zero_preserved':True,'native_id_cap':512,'native_id_max':2147483647,'sources':sources,'runtime':runtime,'native_closure_sha256':closure,'native_commands':[command,link],'native_reused_objects':list(map(str,objects)),'original_source_clean_pins':public.get('source_trees_clean',{}),'native_build_whole_cap_s':460,'native_build_execution_cap_s':430,'prior_failed_native_build_charged_s':111.85619339399273,'native_public_whole_cap_s':600,'execution_cap_s':570,'control_cap_s':120,'new_build_disk_cap_bytes':134217728,'new_public_disk_cap_bytes':536870912,'disk_reserve_bytes':536870912,'hard_file_cap_bytes':33554432,'native_frame_bytes':76800,'native_response_cap_bytes':262144,'raw_row_cap_bytes':1048576,'new_backend_compile':False,'old_native_build_failures_preserved_s':313.71725166800024,'old_seven_job_parity':'48packets/sixexactstreams+160FAST/56grid; actual newdriver48packet parity required beforepublic','native_qualified_positions':0,'live_latency_qualified':False,'GT_read':False,'body_rehash_by_this_source_freeze':False,'closure_authority':'old postcompilation artifact authority remains labelled; new cached inputs are predeclared for this new build'}
    target=HERE/'plan.json';target.write_text(json.dumps(value,indent=2)+'\n');print(hashlib.sha256(target.read_bytes()).hexdigest())

if __name__=='__main__':main()
