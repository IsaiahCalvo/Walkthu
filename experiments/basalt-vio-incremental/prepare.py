"""Original MIT external-only target-at-a-time scheduler patch generator."""
import argparse,difflib,hashlib,importlib.util,json
from pathlib import Path
HERE=Path(__file__).resolve().parent
BASE=HERE.parent/'basalt-vio-wasm'
spec=importlib.util.spec_from_file_location('batch_prepare',BASE/'prepare.py');batch=importlib.util.module_from_spec(spec);spec.loader.exec_module(batch)
sha=batch.sha
UNITS=batch.UNITS

def patch_header(raw):
 text=batch.replace_once(raw,'#include <thread>','#include <memory>\n#include <stdexcept>')
 text=batch.replace_once(text,'    if (processing_thread) {\n      processing_thread->join();\n      processing_thread.reset();\n    }','    // No implicit processing/EOF: the caller uses pumpOneTarget/finishIncremental.')
 text=batch.replace_once(text,'  void addIMUToQueue(', (HERE/'incremental-api.inc').read_text()+'\n  void addIMUToQueue(')
 return batch.replace_once(text,'  std::shared_ptr<std::thread> processing_thread;',(HERE/'incremental-state.inc').read_text().rstrip())

def patch_cpp(raw):
 start=raw.index('template <class Scalar_>\nvoid SqrtKeypointVioEstimator<Scalar_>::initialize(const Eigen::Vector3d& bg_,')
 end=raw.index('template <class Scalar_>\nvoid SqrtKeypointVioEstimator<Scalar_>::addIMUToQueue',start)
 body_start=raw.index('      if (!initialized) {',start)
 body_end=raw.index('      prev_frame = curr_frame;',body_start)+len('      prev_frame = curr_frame;')
 body=raw[body_start:body_end]
 # Preflight proves these queue-exhaustion branches unreachable. Keep them as
 # explicit terminal errors if the invariant is violated, never a partial yield.
 body=body.replace('if (!data) break;','if (!data) throw std::runtime_error("incremental preflight violated");')
 body=body.replace('if (!data.get()) break;','if (!data.get()) throw std::runtime_error("incremental preflight violated");')
 replacement=(HERE/'incremental-worker.inc').read_text().replace('__ORIGINAL_BODY__',body)
 seed_start=raw.index('template <class Scalar_>\nvoid SqrtKeypointVioEstimator<Scalar_>::initialize(\n    int64_t t_ns,')
 seed_signature=raw[seed_start:raw.index(' {',seed_start)+2]
 seed_stub=seed_signature+'\n  throw std::runtime_error("explicit pose initialization unsupported in incremental API");\n}\n\n'
 text=raw[:seed_start]+seed_stub+replacement+'\n'+raw[end:]
 text=batch.replace_once(text,'namespace basalt {','extern "C" void walkthu_basalt_raw_imu(int64_t);\nextern "C" void walkthu_basalt_emit(int64_t);\n\nnamespace basalt {')
 text=batch.replace_once(text,'  imu_data_queue.emplace(data);','  const auto status = ingestIncrementalImu(data);\n  if (status != InputStatus::Accepted && status != InputStatus::Duplicate)\n    throw std::runtime_error("incremental IMU rejected");')
 text=batch.replace_once(text,'  vision_data_queue.push(data);','  throw std::runtime_error("use pumpOneTarget, legacy queued vision unsupported");')
 text=batch.replace_once(text,'  imu_data_queue.pop(data);','  imu_data_queue.pop(data);\n  if (data) walkthu_basalt_raw_imu(data->t_ns);')
 text=batch.replace_once(text,'    out_state_queue->push(data);','    walkthu_basalt_emit(data->t_ns);\n    out_state_queue->push(data);')
 marker='bool SqrtKeypointVioEstimator<Scalar_>::measure('
 if text[text.index(marker):].replace('    walkthu_basalt_emit(data->t_ns);\n','')!=raw[raw.index(marker):]:raise ValueError('numerical measure/optimization suffix changed')
 # Verify the actual retained body differs only by nonnumeric underflow failure.
 extracted=text[text.index('      if (!initialized) {'):text.index('      prev_frame = curr_frame;')+len('      prev_frame = curr_frame;')]
 restored=extracted.replace('if (!data) throw std::runtime_error("incremental preflight violated");','if (!data) break;').replace('if (!data.get()) throw std::runtime_error("incremental preflight violated");','if (!data.get()) break;')
 if restored!=raw[body_start:body_end]:raise ValueError('one-target numerical body changed')
 return text

def prepare(cache,external):
 cache=Path(cache).resolve();external=Path(external).resolve();dependencies=batch.verify(cache)
 port=external/'port';(port/'include/basalt/vi_estimator').mkdir(parents=True,exist_ok=True)
 files={};patch=[]
 for source,target,transform in [(cache/'source/src/vi_estimator/sqrt_keypoint_vio.cpp',port/'sqrt_keypoint_vio.cpp',patch_cpp),(cache/'source/include/basalt/vi_estimator/sqrt_keypoint_vio.h',port/'include/basalt/vi_estimator/sqrt_keypoint_vio.h',patch_header)]:
  raw=source.read_text();target.write_text(transform(raw));files[str(target)]={'original_sha256':sha(source),'patched_sha256':sha(target)}
  patch.extend(difflib.unified_diff(raw.splitlines(True),target.read_text().splitlines(True),fromfile='original/'+str(source.relative_to(cache)),tofile='incremental/'+str(source.relative_to(cache))))
 (HERE/'incremental.patch').write_text(''.join(patch))
 out={'source_commit':batch.SOURCE_PIN,'headers_commit':batch.HEADER_PIN,'dependencies':dependencies,'files':files,'patch_sha256':sha(HERE/'incremental.patch'),
  'measure_and_optimization_suffix_exact':True,'one_target_numeric_body_exact_except_unreachable_underflow_failure':True,'source_clock':'raw source int64 ns, calibration does not revise timestamp',
  'scope':'original full Basalt equations with target-at-a-time scheduler; no phone/native qualification'}
 (external/'prepared.json').write_text(json.dumps(out,indent=2)+'\n');return out
if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--cache',required=True);parser.add_argument('--external',required=True);args=parser.parse_args();print(json.dumps(prepare(args.cache,args.external),indent=2))
