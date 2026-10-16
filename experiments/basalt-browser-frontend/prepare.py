"""MIT external-only minimal original frontend scheduling preparation; no build/data."""
import argparse,difflib,hashlib,json,subprocess
from pathlib import Path
HERE=Path(__file__).resolve().parent
CACHE=Path('/workspace/scratch/basalt-runtime-external')
EXTERNAL=Path('/workspace/scratch/basalt-browser-frontend-external')
SOURCE_PIN='0f3b2b52c807f70ff4e2973ce253c73329eea7bc'
HEADERS_PIN='aa441ba3e51050c47ba1902537792a2e4db7e43d'
FRONTEND=CACHE/'source/include/basalt/optical_flow/frame_to_frame_optical_flow.h'
def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()
def once(raw,before,after):
 if raw.count(before)!=1:raise ValueError('Nonunique original source patch context')
 return raw.replace(before,after,1)
def numerical_body(raw):
 return raw[raw.index('  void processFrame('):raw.index('  EIGEN_MAKE_ALIGNED_OPERATOR_NEW')]
def patch_header(raw):
 result=once(raw,'#include <thread>\n','')
 result=once(result,'    processing_thread.reset(\n        new std::thread(&FrameToFrameOpticalFlow::processingLoop, this));','    // Caller invokes the original public processFrame exactly once per admitted image.')
 result=once(result,'  ~FrameToFrameOpticalFlow() { processing_thread->join(); }','  ~FrameToFrameOpticalFlow() = default;')
 result=once(result,'  std::shared_ptr<std::thread> processing_thread;\n','')
 if numerical_body(result)!=numerical_body(raw):raise ValueError('Original numerical/point-selection body changed')
 return result

def describe():
 for folder,pin in [('source',SOURCE_PIN),('headers',HEADERS_PIN)]:
  if subprocess.check_output(['git','-C',str(CACHE/folder),'rev-parse','HEAD'],text=True).strip()!=pin or subprocess.check_output(['git','-C',str(CACHE/folder),'status','--porcelain'],text=True):raise ValueError('Original source pin/cleanliness changed')
 selected=[FRONTEND,CACHE/'source/include/basalt/optical_flow/optical_flow.h',CACHE/'source/include/basalt/optical_flow/patch.h',CACHE/'source/include/basalt/optical_flow/patterns.h',CACHE/'source/src/optical_flow/optical_flow.cpp',CACHE/'source/include/basalt/utils/keypoints.h',CACHE/'source/src/utils/keypoints.cpp',CACHE/'source/include/basalt/io/dataset_io.h',CACHE/'headers/include/basalt/image/image.h',CACHE/'headers/include/basalt/image/image_pyr.h',CACHE/'source/data/tumvi_512_config.json',HERE.parent/'basalt-vio-wasm/shim/tbb/serial.h',Path('/workspace/scratch/indoor-runtime/experiments/basalt-vio-reactor/reactor.cpp'),Path('/usr/share/doc/libopencv-features2d410/copyright'),Path('/usr/lib/x86_64-linux-gnu/libopencv_features2d.so.4.10.0')]
 raw=FRONTEND.read_text();patched=patch_header(raw)
 return {'scope':'source-only feasibility; no compiler, authored/native image generation or sensor rows executed','source_commit':SOURCE_PIN,'headers_commit':HEADERS_PIN,'selected_files_sha256':{str(p):sha(p)for p in selected},'scheduling_patch_sha256':hashlib.sha256(patched.encode()).hexdigest(),'entire_processFrame_track_add_filter_body_exact':True,'new_compiled_or_WASM_qualification':False,'WASM_blocker':'Actual scalar FAST source acquired and extracted with explicit bounded storage; native parity, target compilation/ABI and cross-stdlib tie behavior remain unproven' if (EXTERNAL/'source-acquisition-receipt.json').exists() else 'Original detector requires actual OpenCV FAST; only native ELF/headers available, no exact FAST source/WASM dependency closure acquired','native_units':['probe.cpp','source/src/utils/keypoints.cpp'],'native_reuse':'Previously compiled backend archive supplies VioConfig; no backend rebuild needed','WASM_candidate_units':['future bounded pixel ingress ABI TU with prepared FrameToFrameOpticalFlow<float,Pattern51> header','generated opencv_fast_scalar.cpp with bounded_cv.hpp','generated basalt_detect_entry.cpp with exact original function body','existing original Basalt/Eigen/Sophus/cereal/fmt/JSON/serial-TBB dependencies; target link not attempted'],'source_clock':'caller-owned exact int64 ns; frontend passes timestamp through but supplies no acquisition/IMU clock validation','native_qualified_positions':0}

def external_root(path):
 root=Path(path).resolve()
 if root!=EXTERNAL and EXTERNAL not in root.parents:raise ValueError('Prepared source must stay in this lane external root')
 return root

def main(external=None):
 receipt=describe();raw=FRONTEND.read_text();patched=patch_header(raw)
 (HERE/'scheduling.patch').write_text(''.join(difflib.unified_diff(raw.splitlines(True),patched.splitlines(True),fromfile='original/frame_to_frame_optical_flow.h',tofile='synchronous/frame_to_frame_optical_flow.h')))
 if external:
  root=external_root(external)
  target=root/'include/basalt/optical_flow/frame_to_frame_optical_flow.h';target.parent.mkdir(parents=True,exist_ok=True);target.write_text(patched);receipt['prepared_header_path']=str(target)
 (HERE/'results/source-feasibility.json').write_text(json.dumps(receipt,indent=2)+'\n')
 return receipt
if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--external');args=parser.parse_args();print(json.dumps(main(args.external),indent=2))
