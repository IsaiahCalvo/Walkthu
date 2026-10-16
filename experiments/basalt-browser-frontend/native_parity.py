"""MIT frozen native-only parity runner. Build/run require parent CPU release."""
import argparse,hashlib,importlib.util,json,os,shutil,subprocess,time,uuid
from pathlib import Path
HERE=Path(__file__).resolve().parent;ROOT=Path('/workspace/scratch/basalt-browser-frontend-external');CACHE=Path('/workspace/scratch/basalt-runtime-external');NATIVE=Path('/workspace/scratch/basalt-public-replay-external/native-prefix')
PUBLIC=Path('/workspace/scratch/indoor-basalt-public-replay/experiments/basalt-public-replay')
OBJECT=Path('/workspace/scratch/basalt-public-replay-external/build/CMakeFiles/basalt_public.dir/workspace/scratch/basalt-runtime-external/source/src/utils/keypoints.cpp.o')
CMAKE=CACHE/'tools-venv/lib/python3.12/site-packages/cmake/data/bin/cmake';NINJA=CACHE/'tools-venv/bin/ninja'
def mod(path,name):
 spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
common=mod(HERE.parent/'jsfeat-device-profiles/run.py','frozen_profile_lifecycle');common.EXTERNAL=ROOT
sha=common.sha;command=common.command
JOBS=[(target,mode)for mode in ['default','disabled']for target in ['frontend_threaded','frontend_direct','frontend_scalar']]+[('detector_compare','matrix')]
def save(name,value):
 payload=json.dumps(value,indent=2)+'\n'
 if len(payload.encode())>1024*1024:raise ValueError('Receipt cap')
 (HERE/'results').mkdir(exist_ok=True);(HERE/'results'/name).write_text(payload)
def common_header_identity(frozen=None):
 actual=HERE.parent/'basalt-runtime/authored/common.h';reference=PUBLIC.parent/'basalt-runtime/authored/common.h'
 identity={'actual_path':str(actual),'reference_path':str(reference),'sha256':sha(reference)}
 if sha(actual)!=identity['sha256']:raise ValueError('Actual compiled local common.h differs from declared original')
 if frozen is not None:
  if frozen.get('compiled_common_header')!=identity or frozen['files_sha256'].get(str(actual))!=identity['sha256']:raise ValueError('Actual compiled local common.h is not pinned')
 return identity

def disk_snapshot():
 files={str(p.relative_to(ROOT)):p.stat().st_size for p in ROOT.rglob('*')if p.is_file()}
 return {'observed_bytes':sum(files.values()),'cap_bytes':128*1024*1024,'files_bytes':files,'during_child_hard_quota':False,'failed_artifacts_retained':True,'measurement':'observed at guard; later failure metadata may add bytes'}
def enforce_disk(snapshot=None):
 snapshot=snapshot or disk_snapshot()
 if snapshot['observed_bytes']>snapshot['cap_bytes']:raise ValueError('Aggregate external disk exceeds128MiB; failed artifacts retained')
 return snapshot

def checked_persist(path,value):
 # No other lane writes ROOT. Account for replacement receipt growth before
 # publication, then check the actual aggregate again after the write.
 payload=json.dumps(value,indent=2)+'\n';snapshot=disk_snapshot();previous=path.stat().st_size if path.exists()else 0
 prospective=snapshot['observed_bytes']-previous+len(payload.encode())
 if prospective>snapshot['cap_bytes']:raise ValueError('Aggregate disk would exceed128MiB on result publication')
 path.write_text(payload);return enforce_disk()

def freeze():
 header=common_header_identity()
 mod(HERE/'prepare.py','prepare_frontend').main(ROOT/'port');mod(HERE/'extract_detector.py','extract_original_detector').generate()
 acquisition=json.loads((ROOT/'source-acquisition-receipt.json').read_text());paths=[p for p in HERE.iterdir()if p.is_file()and p.name!='native-freeze.json'];paths += [Path(header['actual_path']),Path(header['reference_path']),ROOT/'source-acquisition-receipt.json',OBJECT,Path('/workspace/scratch/basalt-public-replay-external/build/compile_commands.json'),HERE.parent/'jsfeat-device-profiles/run.py',PUBLIC/'runtime-freeze.json',CACHE/'source/data/tumvi_512_ds_calib.json',CACHE/'source/data/tumvi_512_config.json',CACHE/'authored-build/backend/libbasalt_headless_subset.a',CACHE/'authored-build/fmt/libfmt.a',CMAKE,NINJA,Path(shutil.which('c++')).resolve()]
 paths += [ROOT/'opencv-4.10.0+dfsg-5'/p for p in acquisition['files']]
 paths += [p for folder in ['port','detector-port']for p in(ROOT/folder).rglob('*')if p.is_file()]
 paths += [p for p in(NATIVE/'usr/include/opencv4').rglob('*')if p.is_file()]
 paths += [p for base in ['eigen-extracted','sophus-extracted','cereal-extracted','json-extracted','fmt-extracted','magic_enum-extracted','tbb-extracted']for p in(CACHE/'deps'/base).rglob('*')if p.is_file()]
 result={'status':'frozen-before-native-build-or-authored-detector-execution','files_sha256':{str(p):sha(p)for p in paths},'compiled_common_header':header,'compiler':str(Path(shutil.which('c++')).resolve()),'native_jobs':JOBS,'compile_cap_s':180,'runtime_cap_s':30,'new_disk_cap_bytes':128*1024*1024,'child_file_cap_bytes':32*1024*1024,'native_qualified_positions':0,'source_transfer_bytes':acquisition['transferred_bytes']};(HERE/'native-freeze.json').write_text(json.dumps(result,indent=2)+'\n');return True

def verify():
 frozen=json.loads((HERE/'native-freeze.json').read_text());common_header_identity(frozen)
 if str(Path(shutil.which('c++')).resolve())!=frozen['compiler']:raise ValueError('Compiler path changed')
 for path,digest in frozen['files_sha256'].items():
  if sha(path)!=digest:raise ValueError('Frozen source/tool/object changed: '+path)
 original=json.loads((PUBLIC/'runtime-freeze.json').read_text())
 for path,digest in original['files_sha256'].items():
  if sha(path)!=digest:raise ValueError('Reused original runtime changed')
 for tree,pin in original['source_trees_clean'].items():
  directory=CACHE/tree
  if subprocess.check_output(['git','-C',str(directory),'rev-parse','HEAD'],text=True).strip()!=pin or subprocess.check_output(['git','-C',str(directory),'status','--porcelain'],text=True):raise ValueError('Original Git source changed')
 return frozen

def build():
 frozen=verify()
 with (ROOT/'native-compile.claim').open('x')as claim:claim.write('one frozen native attempt\n')
 r={'status':'pending','passed':False,'steps':[]};save('native-build.json',r);start=time.monotonic()
 for name,args in [('configure',[CMAKE,'-S',HERE,'-B',ROOT/'native-build','-G','Ninja','-DCMAKE_MAKE_PROGRAM='+str(NINJA),'-DCMAKE_CXX_COMPILER='+frozen['compiler'],'-DCMAKE_BUILD_TYPE=Release','-DBASALT='+str(CACHE),'-DNATIVE='+str(NATIVE),'-DPREPARED='+str(ROOT),'-DKEYPOINT_OBJECT='+str(OBJECT)]),('compile',[CMAKE,'--build',ROOT/'native-build','--parallel','1'])]:
  entry=command(args,ROOT/('native-'+name+'.log'),180-(time.monotonic()-start),64);r['steps'].append(entry);entry['disk_after_child']=disk_snapshot();save('native-build.json',r);enforce_disk(entry['disk_after_child'])
  if entry['exit_code']!=0:return False
 verify();binaries={target:sha(ROOT/'native-build'/target)for target in ['frontend_threaded','frontend_direct','frontend_scalar','detector_compare']};r['disk_before_success']=enforce_disk();elapsed=time.monotonic()-start
 if elapsed>180:raise ValueError('Native compile attempt exceeded inclusive180s cap')
 r.update(status='passed',passed=True,wall_s=elapsed,binaries_sha256=binaries);save('native-build.json',r);return True

def run():
 verify();built=json.loads((HERE/'results/native-build.json').read_text())
 if not built.get('passed'):raise ValueError('Successful matching native build required')
 for target,digest in built['binaries_sha256'].items():
  if sha(ROOT/'native-build'/target)!=digest:raise ValueError('Native binary changed')
 with (ROOT/'native-runtime.claim').open('x')as claim:claim.write('one frozen authored parity attempt\n')
 run_id=uuid.uuid4().hex;folder=ROOT/'native-runs'/run_id;folder.mkdir(parents=True,exist_ok=False)
 r={'run_id':run_id,'status':'pending','passed':False,'jobs':{target+'-'+mode:{'status':'not-executed'}for target,mode in JOBS},'native_qualified_positions':0,'public_data_read':False};used=0
 def persist():
  if not r.get('passed'):save('native-runtime.json',r)
  checked_persist(folder/'receipt.json',r)
  if r.get('passed'):save('native-runtime.json',r)
 persist()
 for target,mode in JOBS:
  key=target+'-'+mode;record=r['jobs'][key]
  try:
   args=[ROOT/'native-build'/target];output=folder/(key+'.bin')
   if target!='detector_compare':args += [CACHE/'source/data/tumvi_512_ds_calib.json',output]+(['disable-optimized']if mode=='disabled'else [])
   record['child']=command(args,folder/(key+'.log'),30-used);used+=record['child']['wall_s'];record['disk_after_child']=disk_snapshot();enforce_disk(record['disk_after_child']);record['aggregate']=json.loads((folder/(key+'.log')).read_text());record['status']='completed'if record['child']['exit_code']==0 else 'failed'
   if output.exists():record['binary_output_sha256']=sha(output);record['binary_output_bytes']=output.stat().st_size
  except Exception as error:record.update(status='failed-output'if 'child'in record else 'not-executed',error=str(error))
  persist();enforce_disk()
 outputs=[v.get('binary_output_sha256')for k,v in r['jobs'].items()if not k.startswith('detector_compare')];r.update(all_scheduler_and_scalar_outputs_identical=len(outputs)==6 and None not in outputs and len(set(outputs))==1,runtime_wall_s_sum=used)
 r['passed']=all(v['status']=='completed'for v in r['jobs'].values())and r['all_scheduler_and_scalar_outputs_identical']and r['jobs']['detector_compare-matrix'].get('aggregate',{}).get('passed')is True;r['status']='passed'if r['passed']else 'failed';verify();r['disk_before_success']=enforce_disk();persist();enforce_disk();return r['passed']

def dispatch(action):
 identifier=uuid.uuid4().hex;target={'build':'native-build.json','run':'native-runtime.json'}.get(action);receipt={'action_id':identifier,'action':action,'status':'pending','passed':False}
 if target:
  previous=HERE/'results'/target
  if previous.exists():history=HERE/'results/history';history.mkdir(exist_ok=True);(history/(identifier+'-'+target)).write_bytes(previous.read_bytes())
  initial=dict(receipt)
  if action=='run':initial['jobs']={target+'-'+mode:{'status':'not-executed'}for target,mode in JOBS}
  save(target,initial)
 save('native-action.json',receipt)
 try:
  if globals()[action]()is not True:raise ValueError('Native action failed integrity/parity')
  receipt.update(status='completed',passed=True);save('native-action.json',receipt);return 0
 except Exception as error:
  receipt.update(status='failed',error_type=type(error).__name__,error=str(error),disk_failure_snapshot=disk_snapshot());save('native-action.json',receipt)
  if target:
   state=json.loads((HERE/'results'/target).read_text());state.update(status='failed',passed=False,error=str(error),disk_failure_snapshot=disk_snapshot());save(target,state)
   if action=='run'and state.get('run_id'):(ROOT/'native-runs'/state['run_id']/'receipt.json').write_text(json.dumps(state,indent=2)+'\n')
  return 1
if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('action',choices=['freeze','build','run']);args=parser.parse_args();raise SystemExit(dispatch(args.action))
