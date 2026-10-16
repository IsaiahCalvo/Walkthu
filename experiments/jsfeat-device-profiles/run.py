"""Frozen bounded streaming frontend profiles → original native backend."""
import argparse,csv,hashlib,importlib.util,json,os,resource,shutil,signal,subprocess,sys,time,uuid
from pathlib import Path
HERE=Path(__file__).resolve().parent
EXTERNAL=Path('/workspace/scratch/jsfeat-device-profiles-external')
BASE=Path('/workspace/scratch/basalt-runtime-external')
PUBLIC=Path('/workspace/scratch/indoor-basalt-public-replay/experiments/basalt-public-replay')
DATA=Path('/workspace/scratch/basalt-public-replay-external/room1-extracted/dataset-room1_512_16')
PYTHON=Path('/workspace/scratch/rgbd-odometry-venv/bin/python')
CMAKE=BASE/'tools-venv/lib/python3.12/site-packages/cmake/data/bin/cmake';NINJA=BASE/'tools-venv/bin/ninja'
CALIB=BASE/'source/data/tumvi_512_ds_calib.json';CONFIG=BASE/'source/data/tumvi_512_config.json'
CASES=[(160,120,'nominal'),(320,240,'nominal'),(512,384,'nominal'),(320,240,'empty'),(320,240,'frozen')]
def case_name(w,h,c):return f'{w}x{h}-{c}'
def sha(path):
 digest=hashlib.sha256()
 with Path(path).open('rb')as f:
  while block:=f.read(1024*1024):digest.update(block)
 return digest.hexdigest()
def save(name,value):
 folder=HERE/'results';folder.mkdir(parents=True,exist_ok=True);payload=json.dumps(value,indent=2)+'\n'
 if len(payload.encode())>1024*1024:raise ValueError('Derived receipt cap')
 (folder/name).write_text(payload)
def disk():
 total=sum(p.stat().st_size for p in EXTERNAL.rglob('*')if p.is_file())
 if total>128*1024*1024:raise ValueError('128MiB new external disk cap')
 return total

def active_group(pgid):
 # Read only process-state/group metadata; no command lines or unrelated data.
 for entry in Path('/proc').iterdir():
  if not entry.name.isdecimal():continue
  try:
   raw=(entry/'stat').read_text();fields=raw[raw.rfind(')')+2:].split()
   if int(fields[2])==pgid and fields[0]not in ['Z','X']:return True
  except (OSError,ValueError,IndexError):continue
 return False
def signal_group(pgid,signum):
 try:os.killpg(pgid,signum)
 except ProcessLookupError:pass
def cleanup_group(child):
 signal_group(child.pid,signal.SIGTERM);deadline=time.monotonic()+3
 while active_group(child.pid)and time.monotonic()<deadline:time.sleep(.02)
 # A leader exiting cannot suppress escalation for its remaining owned group.
 signal_group(child.pid,signal.SIGKILL)
 child.wait();deadline=time.monotonic()+1
 while active_group(child.pid)and time.monotonic()<deadline:time.sleep(.02)
 if active_group(child.pid):raise RuntimeError('Owned process group survived cleanup')

def command(cmd,log,seconds,reservation_mib=32):
 if seconds<=4:raise ValueError('Budget exhausted before child spawn;4s cleanup reservation required')
 if disk()+reservation_mib*1024*1024>128*1024*1024:raise ValueError('Disk reservation unavailable')
 def limits():resource.setrlimit(resource.RLIMIT_FSIZE,(32*1024*1024,32*1024*1024))
 env=dict(os.environ);env.update(OPENBLAS_NUM_THREADS='1',OMP_NUM_THREADS='1',MKL_NUM_THREADS='1')
 start=time.monotonic()
 with log.open('x')as output:
  child=subprocess.Popen([str(x)for x in cmd],stdout=output,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env=env)
  timed_out=False
  try:code=child.wait(timeout=max(.001,seconds-4-(time.monotonic()-start)))
  except subprocess.TimeoutExpired:
   timed_out=True;cleanup_group(child);code=124
  if not timed_out and active_group(child.pid):cleanup_group(child);code=125
 return {'command':[str(x)for x in cmd],'exit_code':code,'wall_s':time.monotonic()-start,'remaining_inclusive_budget_s':seconds,'cleanup_reserved_s':4,'timed_out':timed_out,'owned_group_active_after_cleanup':active_group(child.pid),'external_log_sha256':sha(log)}

def freeze():
 import cv2,numpy as np
 tools={name:str(Path(shutil.which(name)).resolve())for name in ['node','c++']}
 paths=[p for p in HERE.iterdir()if p.is_file()and p.name not in ['freeze.json','README.md']]
 paths += [HERE.parent/'visual-features'/n for n in ['tracker.js','feature-observations.js','vendor/jsfeat-selected.cjs','vendor/JSFEAT-LICENSE','vendor/OPENCV-LK-NOTICE.txt']]
 paths += [HERE.parent/'basalt-runtime/authored/common.h',PUBLIC/'evaluate.py',PUBLIC.parent/'basalt-runtime/authored/evaluate.py',PUBLIC/'runtime-freeze.json',PUBLIC/'dataset-acquisition.json',BASE/'authored-build/backend/libbasalt_headless_subset.a',BASE/'authored-build/fmt/libfmt.a',CALIB,CONFIG,CMAKE,NINJA,PYTHON.resolve(),*[Path(p)for p in tools.values()],*Path(cv2.__file__).parent.glob('cv2*.so'),*Path(np.__file__).parent.glob('_core/_multiarray_umath*.so')]
 receipt={'status':'frozen-before-new-profile-outputs','frozen_utc':__import__('datetime').datetime.now(__import__('datetime').timezone.utc).isoformat(),'python_version':sys.version,'opencv_version':cv2.__version__,'numpy_version':np.__version__,'tool_commands':tools,'dataset_archive_sha256':'20354392eab5cc82c9770ed29cf0130c5acce0db54a257571499008fb34c398f','files_sha256':{str(p):sha(p)for p in paths},'fixed_cases':[case_name(*case)for case in CASES]}
 (HERE/'freeze.json').write_text(json.dumps(receipt,indent=2)+'\n');return True

def verify():
 frozen=json.loads((HERE/'freeze.json').read_text())
 for n,p in frozen['tool_commands'].items():
  if str(Path(shutil.which(n)).resolve())!=p:raise ValueError('Tool command changed')
 for p,h in frozen['files_sha256'].items():
  if sha(p)!=h:raise ValueError('Frozen source/tool changed')
 original=json.loads((PUBLIC/'runtime-freeze.json').read_text())
 for p,h in original['files_sha256'].items():
  if sha(p)!=h:raise ValueError('Original reused runtime leaf changed')
 for tree,commit in original['source_trees_clean'].items():
  directory=BASE/tree
  if subprocess.check_output(['git','-C',str(directory),'rev-parse','HEAD'],text=True).strip()!=commit or subprocess.check_output(['git','-C',str(directory),'status','--porcelain'],text=True):raise ValueError('Original source/header commit or cleanliness changed')
 return frozen

def build():
 verify();EXTERNAL.mkdir(parents=True,exist_ok=True);claim=EXTERNAL/'compile-attempt.claim'
 if claim.exists():raise ValueError('Only one frozen compilation attempt')
 claim.write_text('one serial small wrapper attempt\n');receipt={'status':'pending','execution_integrity_ok':False,'compile_cap_s':180,'attempts':[]};save('build.json',receipt);start=time.monotonic()
 compiler=str(Path(shutil.which('c++')).resolve())
 commands=[('configure',[CMAKE,'-S',HERE,'-B',EXTERNAL/'build','-G','Ninja','-DCMAKE_MAKE_PROGRAM='+str(NINJA),'-DCMAKE_CXX_COMPILER='+compiler,'-DCMAKE_BUILD_TYPE=Release','-DBASALT='+str(BASE),'-DNATIVE=/workspace/scratch/basalt-public-replay-external/native-prefix']),('compile',[CMAKE,'--build',EXTERNAL/'build','--parallel','1'])]
 for phase,cmd in commands:
  record=command(cmd,EXTERNAL/(phase+'.log'),180-(time.monotonic()-start),64);receipt['attempts'].append(record);save('build.json',receipt)
  if record['exit_code']!=0:return False
 verify();receipt.update(status='passed',execution_integrity_ok=True,wall_s=time.monotonic()-start,binary_sha256=sha(EXTERNAL/'build/basalt_jsfeat_profiles'),disk_bytes=disk());save('build.json',receipt);return True

def scorer():
 spec=importlib.util.spec_from_file_location('frozen_original_public_scorer',PUBLIC/'evaluate.py');module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module

def run():
 frozen=verify();build_receipt=json.loads((HERE/'results/build.json').read_text());binary=EXTERNAL/'build/basalt_jsfeat_profiles'
 if not build_receipt.get('execution_integrity_ok')or sha(binary)!=build_receipt['binary_sha256']:raise ValueError('Matching successful native wrapper build required')
 run_id=uuid.uuid4().hex;root=EXTERNAL/'runs'/run_id;root.mkdir(parents=True,exist_ok=False)
 result={'run_id':run_id,'status':'pending','execution_integrity_ok':False,'expected_case_count':5,'candidate_processes_exited':0,'ground_truth_loaded_after_all_candidates':False,'native_qualified_positions':0,'freeze_sha256':sha(HERE/'freeze.json'),'binary_sha256':sha(binary),'cases':{case_name(w,h,c):{'status':'not-executed','width':w,'height':h,'control':c,'expected_queries':1201 if c=='nominal'else 121}for w,h,c in CASES}}
 def persist():
  save('replay.json',result);(root/'receipt.json').write_text(json.dumps(result,indent=2)+'\n')
 persist();native_used=0;frontend_used=0
 check=command([binary,'--self-test',CALIB],root/'native-selftest.log',min(30,240-native_used));native_used+=check['wall_s'];result['native_authored_selftest']=check;persist()
 if check['exit_code']!=0:raise ValueError('Native projection/identity selftests failed')
 check['aggregate']=json.loads((root/'native-selftest.log').read_text())
 for width,height,control in CASES:
  name=case_name(width,height,control);case=result['cases'][name];features=root/(name+'-features.jsonl')
  try:
   case['frontend']=command(['node',HERE/'frontend.mjs',PYTHON,DATA,width,height,control,features,root/(name+'-producer.log')],root/(name+'-frontend.log'),240-frontend_used);frontend_used+=case['frontend']['wall_s']
   case['features_sha256']=sha(features)if features.exists()else None
   if case['frontend']['exit_code']!=0:case['status']='frontend-failed'
   else:case['frontend']['aggregate']=json.loads((root/(name+'-frontend.log')).read_text());case['status']='frontend-complete'
  except Exception as error:case.update(status='frontend-failed-output'if 'frontend'in case else 'frontend-not-executed',error=str(error))
  persist();disk()
 for width,height,control in CASES:
  name=case_name(width,height,control);case=result['cases'][name]
  if case['status']!='frontend-complete':continue
  poses=root/(name+'-poses.jsonl');status=root/(name+'-native-status.json')
  try:
   case['candidate']=command([binary,root/(name+'-features.jsonl'),DATA/'mav0/imu0/data.csv',CALIB,CONFIG,width,height,poses,status],root/(name+'-native.log'),240-native_used);native_used+=case['candidate']['wall_s'];result['candidate_processes_exited']+=1
   case['poses_sha256']=sha(poses)if poses.exists()else None;case['native_status']=json.loads(status.read_text())if status.exists()else None
   case['status']='candidate-complete'if case['candidate']['exit_code']==0 and case['native_status']and case['native_status']['submitted_queries']==case['expected_queries']else 'candidate-failed'
  except Exception as error:case.update(status='candidate-failed-output'if 'candidate'in case else 'candidate-not-executed',error=str(error))
  persist();disk()
 save('execution-before-truth.json',{'run_id':run_id,'candidate_processes_exited':result['candidate_processes_exited'],'all_five_candidates_complete':all(c['status']=='candidate-complete'for c in result['cases'].values()),'ground_truth_read':False,'cases':result['cases']})
 if not all(c['status']=='candidate-complete'for c in result['cases'].values()):raise ValueError('Fixed profile failures retained; no reference scoring')
 original=scorer();truth_path=DATA/'mav0/mocap0/data.csv';truth=original.load_truth(truth_path);result.update(ground_truth_loaded_after_all_candidates=True,truth_relative_path=str(truth_path.relative_to(DATA)),truth_sha256=sha(truth_path))
 with(DATA/'mav0/cam0/data.csv').open()as source:times=[int(row[0])for row in csv.reader(l for l in source if l.strip()and not l.startswith('#'))]
 for width,height,control in CASES:
  name=case_name(width,height,control);case=result['cases'][name];targets=times[:case['expected_queries']];rows=[json.loads(l)for l in(root/(name+'-poses.jsonl')).read_text().splitlines()if l.strip()]
  case['aggregate']=original.audit(rows,truth,targets,control);case['actual_source_intervals_ms']={'min':min(b-a for a,b in zip(targets,targets[1:]))/1e6,'max':max(b-a for a,b in zip(targets,targets[1:]))/1e6,'effective_hz':(len(targets)-1)/((targets[-1]-targets[0])/1e9)};case['status']='completed'
 result.update(status='completed',execution_integrity_ok=all(c['aggregate']['output_contract_violations']==0 and c['aggregate']['missing_output_queries']==0 and c['aggregate']['unexpected_output_queries']==0 for c in result['cases'].values()),frontend_wall_s_total=frontend_used,native_wall_s_total=native_used,disk_bytes=disk(),source_camera_index_sha256=sha(DATA/'mav0/cam0/data.csv'),source_imu_index_sha256=sha(DATA/'mav0/imu0/data.csv'))
 verify();persist();return result['execution_integrity_ok']

def dispatch(action):
 action_id=uuid.uuid4().hex;receipt={'action':action,'action_id':action_id,'status':'pending','execution_integrity_ok':False};target={'build':'build.json','run':'replay.json'}.get(action)
 folder=HERE/'results';folder.mkdir(parents=True,exist_ok=True)
 if target:
  previous=folder/target
  if previous.exists():
   history=folder/'history';history.mkdir(exist_ok=True);(history/(action_id+'-'+target)).write_bytes(previous.read_bytes())
  initial=dict(receipt)
  if action=='run':initial.update(expected_case_count=5,cases={case_name(*c):{'status':'not-executed'}for c in CASES})
  save(target,initial)
 save('action-receipt.json',receipt)
 try:
  if globals()[action]()is not True:raise ValueError('Action did not pass execution integrity')
  receipt.update(status='completed',execution_integrity_ok=True);save('action-receipt.json',receipt);return 0
 except Exception as error:
  receipt.update(status='failed',error_type=type(error).__name__,error=str(error));save('action-receipt.json',receipt)
  if target:
   state=json.loads((folder/target).read_text());state.update(status='failed',execution_integrity_ok=False,error=str(error));save(target,state)
   if action=='run'and state.get('run_id'):(EXTERNAL/'runs'/state['run_id']/'receipt.json').write_text(json.dumps(state,indent=2)+'\n')
  return 1
if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('action',choices=['freeze','build','run']);args=parser.parse_args();sys.exit(dispatch(args.action))
