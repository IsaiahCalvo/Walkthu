"""MIT. Freeze601 input-file metadata and exact serial commands; no decoding, imports, controls or builds."""
import ast,csv,hashlib,json,shlex,time
from pathlib import Path
START=time.monotonic();H=Path(__file__).resolve().parent;F=H.parent/'full-build';BASE=Path('/workspace/scratch/native-basalt-jni-external')
def pin(path):
 p=Path(path);h=hashlib.sha256()
 with p.open('rb')as f:
  for b in iter(lambda:f.read(1024**2),b''):
   if time.monotonic()-START>115:raise TimeoutError('source-freeze120s')
   h.update(b)
 return {'bytes':p.stat().st_size,'sha256':h.hexdigest(),'realpath':str(p.resolve())}
def ref(path):return {'path':str(path),'sha256':pin(path)['sha256']}
for path in H.glob('*.py'):ast.parse(path.read_bytes())
full=json.loads((F/'plan.json').read_bytes());oldprep=json.loads((F/'case-preparation-plan.json').read_bytes());oldstage=json.loads((F/'host-build-plan.json').read_bytes());olddep=json.loads((F/'dependency-plan.json').read_bytes())
assert ref(F/'plan.json')['sha256']=='f3fa55029368a713337d92d571bab380a8824da5961853ee1676e5741e7c11bb'
prior=BASE/'gnu-build-completion-v1/receipt.json';dependency=BASE/'gnu-dependency-completion-v1/receipt.json';assert ref(prior)['sha256']=='b99f8244f551f9a3b27bfefec9670d4c8419f41b74686d7d12812310956eed4b';assert ref(dependency)['sha256']=='5745c96c236c684887bb1b3eed3780bdc5a9a6d1d83b32472999febca52b770a'
build=json.loads(prior.read_bytes());original_host=BASE/'gnu-full-host-v1/host';commands=json.loads((original_host/'compile_commands.json').read_bytes());objects={}
for ent in commands:
 argv=ent.get('arguments')or shlex.split(ent['command']);obj=Path(argv[argv.index('-o')+1]);obj=(obj if obj.is_absolute()else Path(ent['directory'])/obj).resolve()
 if str(Path(ent['file']).resolve())!=str(F/'host_consumer.cpp'):objects[str(obj)]=pin(obj)
assert len(objects)==21
root=Path(oldprep['dataset_root']);camera=root/'mav0/cam0/data.csv';names=[]
with camera.open()as f:
 for index,row in enumerate(csv.reader(line for line in f if line.strip()and not line.startswith('#'))):
  if index>=601:break
  if len(row)!=2 or Path(row[1]).name!=row[1]or not row[1].endswith('.png'):raise ValueError('safe-public-camera-filename')
  names.append(row[1])
assert len(names)==601
public={str(p):pin(p)for p in [camera,root/'mav0/imu0/data.csv',*[root/'mav0/cam0/data'/n for n in names]]}
# Keep numeric public filenames/source identities external, not in Git/reports.
original_public=set(oldprep['public_inputs']);extras={k:v for k,v in oldprep['extra_inputs'].items()if k not in original_public};extras.update(public)
data={k:oldprep[k]for k in ['dataset_root','profiles_helper','pairing_helper','sealed_models','sealed_model_sha256','dataset_rights']};data.update(camera_filenames=names,public_inputs=public,extra_inputs=extras)
metadata=BASE/'long-profile601-inputs-v1.json';payload=(json.dumps(data,indent=2)+'\n').encode()
if metadata.exists()and metadata.read_bytes()!=payload:raise ValueError('immutable-input-metadata-already-exists')
if not metadata.exists():metadata.write_bytes(payload)
owned={str(p):pin(p)for p in sorted(H.iterdir())if p.suffix in ['.py','.cpp','.hpp','.md','.ts']or p.name=='preparation-port.json'}
owned.update({str(p):pin(p)for p in [prior,dependency,F/'plan.json',original_host/'compile_commands.json',metadata,BASE/'gnu-601-preparation-v1/receipt.json',Path('/workspace/scratch/indoor-runtime/experiments/original-flow-native-runtime/controller.mjs'),Path('/workspace/scratch/rgbd-odometry-venv/pyvenv.cfg'),*sorted(Path('/workspace/scratch/rgbd-odometry-venv/lib/python3.12/site-packages').glob('*.pth'))]})
owned.update(build['actual_link_inputs']);owned.update({v['depfile']:pin(v['depfile'])for v in build['actual_compiler_depfiles'].values()})
base={'schema':'walkthu-native-basalt-stage-plan/v1','released':False,'parent_plan':ref(F/'plan.json'),'reaper':oldstage['reaper'],'cleanup_publication_reserve_s':20,'forecast_is_not_measured_peak_or_quota':True,'virtual_is_not_RSS':True,'overlay_reserve_bytes':128*1024**2,'tmp_reserve_bytes':512*1024**2,'extra_inputs':owned,'original_genuine_GNU_build_conservative_charge_s':381.860,'original_first8_case_conservative_charge_s':14.930,'prior_costs_remain_historical_not_free_reuse':True,'fixed_source_count':601,'width':320,'height':240,'configuration_maximum_index':15,'no_GT_or_output_metric_selection':True}
prep=dict(base,prior_charged_wall_s=16.150,prior_failure_receipt=ref(BASE/'gnu-601-preparation-v1/receipt.json'),stage='prepare-public-case',whole_cap_s=180,work_cap_s=160,forecast_additional_bytes=512*1024**2,child_virtual_limit_bytes=2*1024**3,file_cap_bytes=32*1024**2,output_cap_bytes=64*1024**2,preparation_inputs=ref(metadata),command=[oldprep['command'][0],'-B',str(H/'prepare_case.py'),'--plan',str(H/'preparation-plan.json'),'--plan-sha256','@STAGE_PLAN_SHA@','--output','@OUT@/case'])
raw=olddep['commands'][0]['argv'];compiler=raw[0];flags=raw[1:raw.index('-M')];source=str(H/'replay.cpp')
jobs={'compile-limits-controls':[compiler,'-std=gnu++17','-O0','-g0','-pthread','-MD','-MF','@OUT@/limits_controls.d',str(H/'limits_controls.cpp'),'-o','@OUT@/limits_controls'],'authored-limits-controls':['@OUT@/limits_controls'],'new-driver-dependencies':[compiler,*flags,'-M','-MF','@OUT@/replay.pre.d','-MT','replay',source],'compile-replay':[compiler,*flags,'-MD','-MF','@OUT@/replay.o.d','-c',source,'-o','@OUT@/replay.o'],'link-replay':[compiler,'-O1','-DNDEBUG','-Wl,--no-undefined','-pthread','-Wl,-Map=@OUT@/replay-link.map,--trace',*sorted(objects),'@OUT@/replay.o','-o','@OUT@/walkthu_replay','-ldl'],'inspect-replay':[full['python'],'-B',str(F/'inspect_elf.py'),'--platform','gnu-host','@OUT@/walkthu_replay']}
thin=dict(base,stage='thin-GNU-replay-build',whole_cap_s=180,work_cap_s=160,forecast_additional_bytes=1024**3,child_virtual_limit_bytes=2*1024**3,file_cap_bytes=32*1024**2,output_cap_bytes=64*1024**2,prior_build=ref(prior),prior_dependency=ref(dependency),old_compile_commands=str(original_host/'compile_commands.json'),existing_objects=objects,commands=jobs,new_math_compilation=False,sourcepaced_driver_only=True)
runtime=dict(base,stage='run-source-paced-GNU-case',whole_cap_s=120,work_cap_s=100,forecast_additional_bytes=512*1024**2,child_virtual_limit_bytes=2*1024**3,file_cap_bytes=128*1024**2,output_cap_bytes=128*1024**2,original_validator=str(F/'validate_case.py'),expected_frames=601,source_replay_seconds_about=30,profile='existing-measured320x240-config15-author-paired-grid',timing={'camera_source_age_ms':250,'RPC_ms':900,'combined_native_work_ms':900,'first_later_wait_ms':100,'whole_frame_ms':1000,'initialization_ms':5000,'raw_signal_capacity':128,'paired_capacity':64,'camera_queue_capacity':1,'schedule':'source-relative GNUsteady software replay; no physical mapping'},authority={'Android':False,'capture_preprocessing_Service_Binder_JS_UI_excluded':True,'native_qualified':False,'physical_accuracy':None,'walking_heading':None,'map_registration':None,'source_proof_loader':'existingWASI321a proof incompatible; no counterfeit GNU admission'})
result={}
for name,value in [('preparation-plan.json',prep),('build-plan.json',thin),('runtime-plan.json',runtime)]:
 (H/name).write_text(json.dumps(value,indent=2)+'\n');result[name]=pin(H/name)['sha256']
print(json.dumps({'plans':result,'fixed601_files':601,'external_input_manifest_sha256':pin(metadata)['sha256'],'original_objects_to_reuse':21,'new_math_compilation':False,'executed':False}))
