"""Generate an external metadata-only observer copy from the exact pinned source."""
import argparse
import difflib
import hashlib
import json
from pathlib import Path


def main():
 parser=argparse.ArgumentParser();parser.add_argument('--external',required=True);args=parser.parse_args()
 root=Path(args.external).resolve();here=Path(__file__).resolve().parent
 original=root/'source/src/vi_estimator/sqrt_keypoint_vio.cpp'
 expected=json.loads((here.parent/'results/source-license-audit.json').read_text())['file_sha256']['basalt_vio_estimator']
 raw=original.read_bytes()
 if hashlib.sha256(raw).hexdigest()!=expected:raise ValueError('Pinned estimator source changed')
 text=raw.decode()
 declarations='extern "C" void walkthu_basalt_raw_imu(int64_t) __attribute__((weak));\nextern "C" void walkthu_basalt_emit(int64_t) __attribute__((weak));\n\n'
 for before in ['namespace basalt {','  imu_data_queue.pop(data);','    out_state_queue->push(data);']:
  if text.count(before)!=1:raise ValueError('Observer insertion no longer unique')
 text=text.replace('namespace basalt {',declarations+'namespace basalt {',1)
 text=text.replace('  imu_data_queue.pop(data);','  imu_data_queue.pop(data);\n  if (data && walkthu_basalt_raw_imu) walkthu_basalt_raw_imu(data->t_ns);',1)
 text=text.replace('    out_state_queue->push(data);','    if (walkthu_basalt_emit) walkthu_basalt_emit(data->t_ns);\n    out_state_queue->push(data);',1)
 out=root/'authored-instrumented';out.mkdir(exist_ok=True)
 target=out/'sqrt_keypoint_vio.cpp';target.write_text(text)
 patch=''.join(difflib.unified_diff(raw.decode().splitlines(keepends=True),text.splitlines(keepends=True),fromfile='original/src/vi_estimator/sqrt_keypoint_vio.cpp',tofile='instrumented/src/vi_estimator/sqrt_keypoint_vio.cpp'))
 (here/'consumption-observer.patch').write_text(patch)
 metadata={'original_sha256':expected,'instrumented_sha256':hashlib.sha256(target.read_bytes()).hexdigest(),'patch_sha256':hashlib.sha256(patch.encode()).hexdigest(),'math_parameters_changed':False,'source_tree_modified':False,'hooks':['raw IMU clock immediately after pop before calibration or retimestamp','target emission just before queue push'],'target':str(target)}
 (out/'observer.json').write_text(json.dumps(metadata,indent=2)+'\n');print(json.dumps(metadata))


if __name__=='__main__':main()
