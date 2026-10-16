"""Original MIT: deterministic, external-only scheduling/observer adaptation."""
import argparse
import difflib
import hashlib
import json
import subprocess
import tarfile
from pathlib import Path

HERE=Path(__file__).resolve().parent
REPO=HERE.parents[1]
SOURCE_PIN='0f3b2b52c807f70ff4e2973ce253c73329eea7bc'
HEADER_PIN='aa441ba3e51050c47ba1902537792a2e4db7e43d'
UNITS=['vi_estimator/sqrt_keypoint_vio.cpp','linearization/landmark_block.cpp',
 'linearization/linearization_abs_qr.cpp','linearization/linearization_abs_sc.cpp',
 'linearization/linearization_base.cpp','linearization/linearization_rel_sc.cpp',
 'vi_estimator/ba_base.cpp','vi_estimator/landmark_database.cpp','vi_estimator/marg_helper.cpp',
 'vi_estimator/sc_ba_base.cpp','vi_estimator/sqrt_ba_base.cpp','utils/time_utils.cpp',
 'utils/vio_config.cpp','utils/system_utils.cpp']
def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()
def replace_once(text,before,after):
 if text.count(before)!=1:raise ValueError('nonunique scheduling patch context: '+before[:80])
 return text.replace(before,after,1)
def patch_estimator(raw):
 text=replace_once(raw,'namespace basalt {',
  'extern "C" void walkthu_basalt_raw_imu(int64_t);\nextern "C" void walkthu_basalt_emit(int64_t);\n\nnamespace basalt {')
 text=replace_once(text,'  processing_thread.reset(new std::thread(proc_func));','  processing_function = proc_func;')
 text=replace_once(text,'  imu_data_queue.pop(data);','  imu_data_queue.pop(data);\n  if (data) walkthu_basalt_raw_imu(data->t_ns);')
 text=replace_once(text,'    out_state_queue->push(data);','    walkthu_basalt_emit(data->t_ns);\n    out_state_queue->push(data);')
 marker='bool SqrtKeypointVioEstimator<Scalar_>::measure('
 original=raw[raw.index(marker):]
 patched=text[text.index(marker):].replace('    walkthu_basalt_emit(data->t_ns);\n','')
 if original!=patched:raise ValueError('estimator equations changed')
 return text

def patch_header(raw):
 text=replace_once(raw,'#include <thread>','#include <functional>')
 text=replace_once(text,'    if (processing_thread) {\n      processing_thread->join();\n      processing_thread.reset();\n    }',
  '    if (processing_function) {\n      auto work = std::move(processing_function);\n      processing_function = nullptr;\n      work();\n    }')
 return replace_once(text,'  std::shared_ptr<std::thread> processing_thread;','  std::function<void()> processing_function;')

def patch_clang_keywords(raw,blocks=3,segments=1):
 if raw.count('.template block(')!=blocks or raw.count('.template segment(')!=segments:raise ValueError('unexpected redundant template contexts')
 return raw.replace('.template block(','.block(').replace('.template segment(','.segment(')

def patch_driver(raw):
 text=raw
 for line in ['#include <atomic>\n','#include <mutex>\n','#include <thread>\n','std::mutex observerMutex;\n',' std::lock_guard<std::mutex> lock(observerMutex);\n']:
  text=replace_once(text,line,'')
 text=replace_once(text,'  {std::lock_guard<std::mutex> lock(observerMutex);auto found=emissions.find(target);',
  '  {auto found=emissions.find(target);')
 text=replace_once(text,' std::atomic<int> outputCount=0,eligibleCount=0;',' int outputCount=0,eligibleCount=0;')
 text=replace_once(text,' std::thread receiver([&]{while(true){',' auto receiver=[&]{while(true){')
 text=replace_once(text,' }});',' }};')
 text=replace_once(text,'receiver.join();','receiver();')
 text=text.replace('outputCount.load()','outputCount').replace('eligibleCount.load()','eligibleCount')
 text=replace_once(text,' vio->initialize(Eigen::Vector3d::Zero(),Eigen::Vector3d::Zero());',
  ' vio->vision_data_queue.set_capacity(2048);vio->imu_data_queue.set_capacity(2048);outputs.set_capacity(2048);\n vio->initialize(Eigen::Vector3d::Zero(),Eigen::Vector3d::Zero());')
 text=replace_once(text,'  packets.push_back(std::move(row));',
  '  if(packets.size()>=2048)throw std::runtime_error("Batch event capacity exceeded");\n  packets.push_back(std::move(row));')
 return text

def verify(cache):
 for folder,pin in [('source',SOURCE_PIN),('headers',HEADER_PIN)]:
  if subprocess.check_output(['git','-C',str(cache/folder),'rev-parse','HEAD'],text=True).strip()!=pin:raise ValueError('source pin')
  if subprocess.check_output(['git','-C',str(cache/folder),'status','--porcelain'],text=True):raise ValueError('source cache not clean')
 pins=json.loads((REPO/'experiments/basalt-runtime/source-pins.json').read_text())
 selected={name:details for group in ['dependencies','headless_dependencies'] for name,details in pins[group].items() if name in ['eigen','sophus','cereal','fmt','json','magic_enum']}
 verified={}
 for name,details in selected.items():
  archive=cache/'deps'/(name+'.tar.gz')
  if sha(archive)!=details['observed_sha256']:raise ValueError('dependency archive changed: '+name)
  count=0;root=(cache/'deps'/(name+'-extracted')).resolve()
  with tarfile.open(archive,'r:gz') as tar:
   for member in tar:
    if not member.isfile():continue
    target=(root/member.name).resolve()
    if root not in target.parents or not member.name.startswith(details['root']+'/'):raise ValueError('dependency path')
    if hashlib.sha256(tar.extractfile(member).read()).hexdigest()!=sha(target):raise ValueError('dependency extraction changed: '+name)
    count+=1
  verified[name]={'archive_sha256':sha(archive),'regular_files_verified':count}
 return verified

def prepare(cache,external):
 cache=Path(cache).resolve();external=Path(external).resolve()
 if external==REPO or REPO in external.parents:raise ValueError('external build required')
 dependencies=verify(cache);port=external/'port';port.mkdir(parents=True,exist_ok=True)
 patch=[];files={}
 entries=[(cache/'source/src/vi_estimator/sqrt_keypoint_vio.cpp',port/'sqrt_keypoint_vio.cpp',patch_estimator),
  (cache/'source/include/basalt/vi_estimator/sqrt_keypoint_vio.h',port/'include/basalt/vi_estimator/sqrt_keypoint_vio.h',patch_header),
  (REPO/'experiments/basalt-runtime/authored/estimate.cpp',port/'estimate.cpp',patch_driver),
  (cache/'source/src/linearization/linearization_abs_qr.cpp',port/'linearization_abs_qr.cpp',patch_clang_keywords),
  (cache/'source/src/linearization/linearization_abs_sc.cpp',port/'linearization_abs_sc.cpp',lambda raw:patch_clang_keywords(raw,2,1)),
  (cache/'source/src/linearization/linearization_rel_sc.cpp',port/'linearization_rel_sc.cpp',lambda raw:patch_clang_keywords(raw,2,1))]
 for original,target,transform in entries:
  raw=original.read_text();modified=transform(raw);target.parent.mkdir(parents=True,exist_ok=True);target.write_text(modified)
  label=str(original.relative_to(cache)) if cache in original.parents else 'authored/estimate.cpp'
  patch.extend(difflib.unified_diff(raw.splitlines(True),modified.splitlines(True),fromfile='original/'+label,tofile='synchronous/'+label))
  files[str(target)]={'original_sha256':sha(original),'patched_sha256':sha(target)}
 (port/'common.h').write_bytes((REPO/'experiments/basalt-runtime/authored/common.h').read_bytes())
 diff=''.join(patch);(HERE/'synchronous-observer.patch').write_text(diff)
 manifest={'source_commit':SOURCE_PIN,'headers_commit':HEADER_PIN,'dependencies':dependencies,'patch_sha256':hashlib.sha256(diff.encode()).hexdigest(),
  'files':files,'math_suffix_verified_unchanged':True,'common_header_sha256':sha(port/'common.h'),
  'protocol_sha256':sha(HERE/'protocol.md'),'source_units':{unit:sha(cache/'source/src'/unit) for unit in UNITS},
  'scheduling':'offline deferred complete upstream worker; full-range serial reducers; bounded FIFO, never live/step qualification'}
 (external/'prepared.json').write_text(json.dumps(manifest,indent=2)+'\n');return manifest
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--cache',required=True);p.add_argument('--external',required=True);args=p.parse_args()
 print(json.dumps(prepare(args.cache,args.external),indent=2))
