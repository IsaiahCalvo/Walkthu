"""Bounded, fresh, fail-closed integration run. Never prints rows or coordinates."""
import argparse,hashlib,importlib.util,json,os,resource,shutil,signal,subprocess,sys,time,uuid
from pathlib import Path
HERE=Path(__file__).resolve().parent
EXTERNAL=Path('/workspace/scratch/jsfeat-basalt-replay-external')
BASE=Path('/workspace/scratch/basalt-runtime-external')
CMAKE=BASE/'tools-venv/lib/python3.12/site-packages/cmake/data/bin/cmake'
NINJA=BASE/'tools-venv/bin/ninja'
PUBLIC=Path('/workspace/scratch/indoor-basalt-public-replay/experiments/basalt-public-replay')
DATASET=Path('/workspace/scratch/basalt-public-replay-external/room1-extracted/dataset-room1_512_16')
CALIB=BASE/'source/data/tumvi_512_ds_calib.json';CONFIG=BASE/'source/data/tumvi_512_config.json'

def sha(p):
 h=hashlib.sha256()
 with Path(p).open('rb')as f:
  while b:=f.read(1024*1024):h.update(b)
 return h.hexdigest()
def save(name,value):(HERE/'results'/name).write_text(json.dumps(value,indent=2)+'\n')
def verify():
 frozen=json.loads((HERE/'source-pins.json').read_text())
 for name,path in frozen['tool_commands'].items():
  if str(Path(shutil.which(name)).resolve())!=path:raise ValueError('Tool command resolution changed: '+name)
 for name,digest in frozen['files_sha256'].items():
  if sha(Path(name))!=digest:raise ValueError('Frozen source/dependency changed: '+name)
 upstream=json.loads((PUBLIC/'runtime-freeze.json').read_text())
 for name,digest in upstream['files_sha256'].items():
  if sha(Path(name))!=digest:raise ValueError('Original runtime leaf changed: '+name)
 for tree,commit in upstream['source_trees_clean'].items():
  directory=BASE/tree
  actual=subprocess.check_output(['git','-C',str(directory),'rev-parse','HEAD'],text=True).strip()
  dirty=subprocess.check_output(['git','-C',str(directory),'status','--porcelain'],text=True)
  if actual!=commit or dirty:raise ValueError('Original source/header pin or cleanliness mismatch')
 return frozen
def disk():
 total=sum(p.stat().st_size for p in EXTERNAL.rglob('*')if p.is_file())
 if total>128*1024*1024:raise ValueError('128MiB new disk budget exceeded')
 return total

def command(cmd,log,seconds,reservation_mib=32):
 if seconds<=0:raise ValueError('Budget exhausted before child spawn')
 if disk()+reservation_mib*1024*1024>128*1024*1024:raise ValueError('Insufficient conservative disk reservation')
 def child_limits():resource.setrlimit(resource.RLIMIT_FSIZE,(32*1024*1024,32*1024*1024))
 start=time.monotonic()
 with log.open('x')as f:
  child=subprocess.Popen([str(x)for x in cmd],stdout=f,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=child_limits)
  try:code=child.wait(timeout=seconds)
  except subprocess.TimeoutExpired:
   os.killpg(child.pid,signal.SIGTERM)
   try:child.wait(timeout=3)
   except subprocess.TimeoutExpired:os.killpg(child.pid,signal.SIGKILL);child.wait()
   code=124
 return {'command':[str(x)for x in cmd],'exit_code':code,'wall_s':time.monotonic()-start,'log_sha256':sha(log)}

def freeze():
 import cv2,numpy as np
 tool_commands={name:str(Path(shutil.which(name)).resolve())for name in ['node','c++']}
 files=[p for p in HERE.iterdir()if p.is_file()and p.name not in ['source-pins.json','README.md']]
 files += [HERE.parent/'visual-features'/p for p in ['tracker.js','feature-observations.js','vendor/jsfeat-selected.cjs','vendor/JSFEAT-LICENSE','vendor/OPENCV-LK-NOTICE.txt']]
 files += [HERE.parent/'basalt-runtime/authored/common.h',PUBLIC/'public_vio.cpp',PUBLIC/'evaluate.py',PUBLIC.parent/'basalt-runtime/authored/evaluate.py',PUBLIC/'runtime-freeze.json',BASE/'authored-build/backend/libbasalt_headless_subset.a',BASE/'authored-build/fmt/libfmt.a',BASE/'authored-build/gnu_14.2_cxx17_64_release/libtbb.so',CALIB,CONFIG]
 files += [CMAKE,NINJA,Path(sys.executable).resolve(),*[Path(p)for p in tool_commands.values()],*Path(cv2.__file__).parent.glob('cv2*.so'),*Path(np.__file__).parent.glob('_core/_multiarray_umath*.so')]
 record={'tool_commands':tool_commands,'python_version':sys.version,'opencv_version':cv2.__version__,'numpy_version':np.__version__,'status':'pre-data-frozen','frozen_utc':__import__('datetime').datetime.now(__import__('datetime').timezone.utc).isoformat(),'base_commit':'2aca897c3ed59d73f0fa7d362f3367a5862dca7d','basalt_commit':'0f3b2b52c807f70ff4e2973ce253c73329eea7bc','headers_commit':'aa441ba3e51050c47ba1902537792a2e4db7e43d','dataset_archive_sha256':'20354392eab5cc82c9770ed29cf0130c5acce0db54a257571499008fb34c398f','files_sha256':{str(p):sha(p)for p in files}}
 (HERE/'source-pins.json').write_text(json.dumps(record,indent=2)+'\n');return True

def build():
 verify();EXTERNAL.mkdir(exist_ok=True)
 receipt={'status':'pending','execution_integrity_ok':False,'compile_cap_s':180,'compiler_release_required':True,'attempts':[]};save('build.json',receipt)
 if (EXTERNAL/'build-attempt.claim').exists():raise ValueError('Only one frozen compilation attempt allowed')
 (EXTERNAL/'build-attempt.claim').write_text('one frozen build attempt\n')
 start=time.monotonic()
 for phase,cmd in [('configure',[CMAKE,'-S',HERE,'-B',EXTERNAL/'build','-G','Ninja','-DCMAKE_MAKE_PROGRAM='+str(NINJA),'-DCMAKE_CXX_COMPILER='+str(Path(shutil.which('c++')).resolve()),'-DCMAKE_BUILD_TYPE=Release','-DBASALT='+str(BASE),'-DNATIVE=/workspace/scratch/basalt-public-replay-external/native-prefix']),('compile',[CMAKE,'--build',EXTERNAL/'build','--parallel','1'])]:
  record=command(cmd,EXTERNAL/(phase+'.log'),180-(time.monotonic()-start),64);receipt['attempts'].append(record);save('build.json',receipt)
  if record['exit_code']!=0:receipt['status']='failed';save('build.json',receipt);return False
 verify();binary=EXTERNAL/'build/basalt_jsfeat';receipt.update(status='passed',execution_integrity_ok=True,binary_sha256=sha(binary),wall_s=time.monotonic()-start,disk_bytes=disk());save('build.json',receipt);return True

def run():
 verify();built=json.loads((HERE/'results/build.json').read_text());binary=EXTERNAL/'build/basalt_jsfeat'
 if not built.get('execution_integrity_ok')or sha(binary)!=built['binary_sha256']:raise ValueError('No matching successful build')
 runid=uuid.uuid4().hex;root=EXTERNAL/'runs'/runid;root.mkdir(parents=True)
 result={'run_id':runid,'status':'pending','execution_integrity_ok':False,'ground_truth_loaded_after_all_candidates':False,'native_qualified_positions':0,'cases':{},'preprocessing':[],'source_pins_sha256':sha(HERE/'source-pins.json'),'binary_sha256':sha(binary)};save('replay.json',result)
 check=command([binary,'--self-test',CALIB],root/'selftest.log',20);result['native_authored_selftest']=check
 if check['exit_code']!=0:raise ValueError('Native authored transform/IMU tests failed')
 used=0
 for name,cmd in [('prepare',[sys.executable,HERE/'prepare.py',DATASET,root/'stage'])]+[(c,['node',HERE/'frontend.mjs',root/'stage',c,root/(c+'-features.jsonl')])for c in ['nominal','empty','frozen']]:
  r=command(cmd,root/(name+'.log'),120-used);used+=r['wall_s'];result['preprocessing'].append(r);save('replay.json',result)
  if r['exit_code']!=0:raise ValueError('Fixed staging/frontend failed')
  r['aggregate']=json.loads((root/(name+'.log')).read_text());disk()
  if name=='prepare':result['staged_inputs_sha256']={n:sha(root/'stage'/n)for n in ['images.gray8','camera.jsonl']};result['source_camera_index_sha256']=sha(DATASET/'mav0/cam0/data.csv');result['source_imu_index_sha256']=sha(DATASET/'mav0/imu0/data.csv')
 used=check['wall_s'];pending=[]
 for control in ['nominal','empty','frozen']:
  output=root/(control+'-poses.jsonl');status=root/(control+'-status.json');features=root/(control+'-features.jsonl')
  r=command([binary,features,DATASET/'mav0/imu0/data.csv',CALIB,CONFIG,output,status],root/(control+'-candidate.log'),180-used);used+=r['wall_s']
  r['features_sha256']=sha(features);r['poses_sha256']=sha(output)if output.exists()else None;r['status']=json.loads(status.read_text())if status.exists()else None
  result['cases'][control]=r;pending.append((control,output,features));save('replay.json',result);disk()
 # Durable receipt proves all candidate processes exited before reference loader.
 save('execution-before-truth.json',{'run_id':runid,'all_candidate_processes_exited':True,'candidate_records':result['cases'],'ground_truth_read':False})
 if any(r['exit_code']!=0 for r in result['cases'].values()):raise ValueError('Candidate failed; retain outputs without scoring')
 spec=importlib.util.spec_from_file_location('frozen_public_scorer',PUBLIC/'evaluate.py');scorer=importlib.util.module_from_spec(spec);spec.loader.exec_module(scorer)
 truthpath=next((DATASET/'mav0'/n/'data.csv'for n in ['state_groundtruth_estimate0','gt','mocap0']if(DATASET/'mav0'/n/'data.csv').exists()),None)
 if truthpath is None:raise ValueError('Missing source reference')
 truth=scorer.load_truth(truthpath);result['ground_truth_loaded_after_all_candidates']=True;result['truth_relative_path']=str(truthpath.relative_to(DATASET));result['truth_sha256']=sha(truthpath)
 for control,output,features in pending:
  rows=[json.loads(l)for l in output.read_text().splitlines()if l.strip()];targets=[int(json.loads(l)['source_ns'])for l in features.read_text().splitlines()if l.strip()]
  result['cases'][control]['aggregate']=scorer.audit(rows,truth,targets,control)
 result.update(status='completed',execution_integrity_ok=all(r['aggregate']['output_contract_violations']==0 for r in result['cases'].values()),disk_bytes=disk(),candidate_wall_s=used,preprocessing_wall_s=sum(r['wall_s']for r in result['preprocessing']))
 verify();save('replay.json',result);return result['execution_integrity_ok']

def dispatch(action):
 receipt={'action':action,'action_id':uuid.uuid4().hex,'status':'pending','execution_integrity_ok':False}
 target={'build':'build.json','run':'replay.json'}.get(action)
 if target:save(target,receipt)
 save('action-receipt.json',receipt)
 try:
  if globals()[action]() is not True:raise ValueError('Action did not pass execution integrity')
  receipt.update(status='completed',execution_integrity_ok=True);save('action-receipt.json',receipt);return 0
 except Exception as error:
  receipt.update(status='failed',error_type=type(error).__name__,error=str(error));save('action-receipt.json',receipt)
  if target:
   current=json.loads((HERE/'results'/target).read_text());current.update(status='failed',execution_integrity_ok=False,error=str(error));save(target,current)
  return 1
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('action',choices=['freeze','build','run']);a=p.parse_args();sys.exit(dispatch(a.action))
