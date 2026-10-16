"""Freeze source/binary/dependency inputs before public sensor/GT access."""
import hashlib,json,subprocess
from pathlib import Path


def sha(path):
 h=hashlib.sha256()
 with path.open('rb')as source:
  while block:=source.read(1024*1024):h.update(block)
 return h.hexdigest()


def main():
 here=Path(__file__).resolve().parent;base=Path('/workspace/scratch/basalt-runtime-external');external=Path('/workspace/scratch/basalt-public-replay-external');binary=external/'build/basalt_public'
 build=json.loads((here/'results/ready-build.json').read_text())
 if build['build_exit']!=0 or not build['inputs_unchanged']or build['total_build_wall_s']>900:raise ValueError('No valid bounded compiled runtime')
 for path,digest in build['frozen_inputs_sha256'].items():
  if sha(Path(path))!=digest:raise ValueError('Compiled source changed')
 files=[p for p in here.iterdir()if p.is_file()and p.name!='runtime-freeze.json'and p.suffix!='.log']
 files+=[here.parent/'basalt-runtime/authored/common.h',here.parent/'basalt-runtime/authored/evaluate.py',binary,base/'source/data/tumvi_512_ds_calib.json',base/'source/data/tumvi_512_config.json',base/'authored-build/backend/libbasalt_headless_subset.a',base/'authored-build/fmt/libfmt.a',base/'tumvi-primary.html',base/'tumvi-paper.pdf',base/'room1.tar.md5',here/'results/native-tests.json',here/'results/ready-build.json',external/'native-prefix/usr/share/doc/libopencv-core-dev/copyright',external/'native-prefix/usr/share/doc/libopengv-dev/copyright']
 trees={}
 for name in ['source','headers']:
  status=subprocess.check_output(['git','-C',str(base/name),'status','--porcelain'],text=True)
  if status.strip():raise ValueError('Pinned original source changed')
  trees[name]=subprocess.check_output(['git','-C',str(base/name),'rev-parse','HEAD'],text=True).strip()
 for name in ['source/include/basalt/optical_flow/frame_to_frame_optical_flow.h','source/include/basalt/optical_flow/patch.h','source/include/basalt/optical_flow/patterns.h','source/src/utils/keypoints.cpp','headers/include/basalt/calibration/calib_bias.hpp','headers/include/basalt/camera/generic_camera.hpp']:
  files.append(base/name)
 dynamic=subprocess.check_output(['ldd',str(binary)],text=True)
 if 'not found'in dynamic:raise ValueError('Missing dynamic dependency')
 for line in dynamic.splitlines():
  tokens=line.split();paths=[Path(t)for t in tokens if t.startswith('/')]
  files+=paths
 result={'schema_version':1,'frozen_before_public_sensor_or_GT_access':True,'no_public_data_acquired':True,'source_trees_clean':trees,'binary_sha256':sha(binary),'files_sha256':{str(p):sha(p)for p in sorted(set(files))},'actual_dynamic_linkage':dynamic,'method':'unchanged original optical-flow specialization and keypoints + original VIO backend with raw-consumed/emission metadata observers','qualification':'source diagnostics only, native positions remain unqualified','all_candidate_runs_finish_before_GT_open':True}
 (here/'runtime-freeze.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'runtime_freeze_sha256':sha(here/'runtime-freeze.json'),'frozen_files':len(result['files_sha256']),'protocol_sha256':sha(here/'protocol.md'),'binary_sha256':sha(binary)}))


if __name__=='__main__':main()
