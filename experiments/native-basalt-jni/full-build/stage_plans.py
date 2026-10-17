"""MIT. Freeze source-only GNU stages/public-prefix inputs; no decoder, IMU row parser or compiler execution."""
from pathlib import Path
import csv,hashlib,json,re,sys
H=Path(__file__).resolve().parent;ROOT=H.parent
PROJECT=Path('/workspace/scratch/indoor-runtime')
DATA=Path('/workspace/scratch/basalt-public-replay-external/room1-extracted/dataset-room1_512_16')
SEALED=Path('/tmp/walkthu-basalt-frontend-pipeline-external/worker-assets-e2da3313-5f34-43c1-ae9b-6ccbdb9bcac4/assets/sealed-assets.mjs')
VENV=Path('/workspace/scratch/rgbd-odometry-venv')
def pin(path):
 p=Path(path);d=hashlib.sha256()
 with p.open('rb')as f:
  for b in iter(lambda:f.read(1024**2),b''):d.update(b)
 return {'bytes':p.stat().st_size,'sha256':d.hexdigest(),'realpath':str(p.resolve())}
def main():
 parent=H/'plan.json';full=json.loads(parent.read_bytes());parentpin={'path':str(parent),'sha256':pin(parent)['sha256']}
 reaper=PROJECT/'experiments/go-webview-vio-bridge/reaping.py';rv={'path':str(reaper),'sha256':pin(reaper)['sha256']}
 def stage(name,whole,work,forecast,virtual,cap):return {'schema':'walkthu-native-basalt-stage-plan/v1','released':False,'stage':name,'parent_plan':parentpin,'reaper':rv,'whole_cap_s':whole,'work_cap_s':work,'cleanup_publication_reserve_s':whole-work,'forecast_additional_bytes':forecast,'forecast_is_not_measured_peak_or_quota':True,'child_virtual_limit_bytes':virtual,'virtual_is_not_RSS':True,'file_cap_bytes':cap,'output_cap_bytes':cap,'overlay_reserve_bytes':128*1024**2,'tmp_reserve_bytes':512*1024**2,'extra_inputs':{}}
 variables=dict(re.findall(r'set\((\w+) "([^"]+)"\)',(ROOT/'prepared/inputs.cmake').read_text()));variables.update(WB_ROOT=str(ROOT),WB_DEPS=variables['WB_CACHE']+'/deps')
 def expand(s):
  for k,v in variables.items():s=s.replace('${'+k+'}',v)
  if '${'in s:raise ValueError('unresolved-CMake-path')
  return s
 cm=(H/'CMakeLists.txt').read_text();block=re.search(r'add_executable\(walkthu_basalt_host(.*?)\)\n',cm,re.S)[1];sources=[str(H/'host_consumer.cpp')]+[expand(s)for s in re.findall(r'"([^"]+)"',block)]
 incblock=re.search(r'target_include_directories\(walkthu_basalt_host PRIVATE(.*?)\)\n',cm,re.S)[1];includes=[expand(s)for s in re.findall(r'"([^"]+)"',incblock)]
 if len(sources)!=22 or len(set(sources))!=22 or not set(full['math_translation_units'])<=set(sources):raise ValueError('exact-22-real-GNU-TUs')
 prefix=['/usr/bin/c++','-std=gnu++17','-O1','-g0','-DNDEBUG','-DBASALT_INSTANTIATIONS_DOUBLE','-DEIGEN_DONT_PARALLELIZE','-fPIC','-fexceptions','-frtti','-pthread',*['-I'+p for p in includes]]
 dependency=stage('gnu-dependencies',180,160,512*1024**2,384*1024**2,32*1024**2)
 dependency.update(commands=[{'source':s,'cwd':str(ROOT),'argv':prefix+['-M','-MF','@OUT@/unit-'+str(i)+'.d','-MT','unit',s]}for i,s in enumerate(sources)],authored_protocol_controls=(H/'protocol_controls.py').read_text().count(' def test_'),no_CMake_configuration=True,no_objects_or_assembler_or_linker=True,no_JNI_or_javac=True,preprocessor_resource_basis='lexing/expanding22existingTUs only; no template code generation; compiler per-process AS384MiB plus Python/driver overhead;512MiB remains an unmeasured forecast',unknown_system_headers='record exact observed hashes for root expensive-build admission; do not automatically compile them')
 build=stage('gnu-build',1800,1770,4*1024**3,6*1024**3,192*1024**2);build['required_dependency_receipt']='exact actual dependency stage receipt SHA supplied in external root admission; source/headers rechecked and CMake signatures must match before build'
 # Read the camera INDEX only to pin fixed input filenames, not PNG bodies as
 # images, IMU samples, target metrics or any GT path. All file hashes are inputs.
 names=[]
 with (DATA/'mav0/cam0/data.csv').open()as f:
  for row in csv.reader(line for line in f if line.strip()and not line.startswith('#')):
   if len(row)!=2 or Path(row[1]).name!=row[1]or not row[1].endswith('.png'):raise ValueError('public-camera-index-filename')
   names.append(row[1])
   if len(names)==8:break
 if len(names)!=8:raise ValueError('fixed-eight-camera-inputs')
 public={str(p):pin(p)for p in [DATA/'mav0/cam0/data.csv',DATA/'mav0/imu0/data.csv',*[DATA/'mav0/cam0/data'/name for name in names]]}
 tail=SEALED.read_text().split('export const files=',1)[1];models,end=json.JSONDecoder().raw_decode(tail)
 if tail[end:].strip()!=';'or set(models)!={'calibration.json','config.json'}:raise ValueError('known-existing-model-artifact')
 cal=json.loads(models['calibration.json'])['value0']
 if cal['resolution']!=[[320,240]]or cal['intrinsics'][0]['camera_type']!='ds':raise ValueError('compatible-existing320-model-required')
 modelsha={name:hashlib.sha256(b.encode()).hexdigest()for name,b in models.items()}
 if modelsha['config.json']!='ede9b2987b8962877a7b3447964b23fe00a353d6eec61e9f47869a36c5794de9':raise ValueError('existing-config15-byte-identity')
 extra=dict(public)
 helpers=[PROJECT/'experiments/jsfeat-device-profiles/producer.py',PROJECT/'experiments/native-worker-vio/public-observer-check/producer.py',PROJECT/'experiments/basalt-frontend-pipeline/producer.py',PROJECT/'experiments/basalt-frontend-pipeline/worker/materialize.cjs',PROJECT/'experiments/basalt-public-replay/dataset-acquisition.json',SEALED,VENV/'bin/python',Path(sys.executable).resolve()]
 for p in helpers:extra[str(p)]=pin(p)
 site=VENV/'lib/python3.12/site-packages'
 for package in ['cv2','numpy','numpy.libs','opencv_python.libs']:
  folder=site/package
  if not folder.is_dir():continue
  for p in folder.rglob('*'):
   if p.is_file()and not {'tests','__pycache__'}.intersection(p.relative_to(folder).parts)and(p.suffix=='.py'or '.so'in p.name):extra[str(p)]=pin(p)
 old=json.loads((PROJECT/'experiments/basalt-frontend-pipeline/plan.json').read_bytes());missing=[]
 for path in old['native_closure_sha256']:
  if Path(path).is_file():extra[path]=pin(path)
  else:missing.append(path)
 rights=json.loads((PROJECT/'experiments/basalt-public-replay/dataset-acquisition.json').read_bytes())
 prep=stage('prepare-public-case',180,160,512*1024**2,2*1024**3,16*1024**2)
 prep.update(extra_inputs=extra,public_inputs=public,profiles_helper=str(helpers[0]),pairing_helper=str(helpers[1]),dataset_root=str(DATA),camera_filenames=names,expected_frames=8,sealed_models=str(SEALED),sealed_model_sha256=modelsha,dataset_rights={k:rights[k]for k in ['license','primary_source_url','attribution','observed_sha256']},legacy_loader_candidates_missing=missing,source_profile='existing measured room1 source20Hz320x240 first8camera prefix, not480/high-detail or Android delivery',GT_read=False,target_metrics_used=False,IMU_samples_parsed_during_freeze=False,PNG_decoded_during_freeze=False)
 prepfile=H/'case-preparation-plan.json'
 # Plan's own SHA is supplied at actual launch, not embedded recursively.
 prep['command']=[str(VENV/'bin/python'),'-B',str(H/'prepare_case.py'),'--plan',str(prepfile),'--plan-sha256','@STAGE_PLAN_SHA@','--output','@OUT@/case']
 execute=stage('run-GNU-case',120,100,512*1024**2,2*1024**3,32*1024**2);execute.update(expected_frames=8,required_artifacts='actual GNU build receipt/ELF and actual fixed case-preparation receipt/case, all exact hashes in external root admission',no_accuracy_or_latency_gate=True)
 results={}
 for filename,value in [('dependency-plan.json',dependency),('host-build-plan.json',build),('case-preparation-plan.json',prep),('case-run-plan.json',execute)]:
  path=H/filename;path.write_text(json.dumps(value,indent=2)+'\n');results[filename]=pin(path)['sha256']
 print(json.dumps({'parent_plan_sha256':parentpin['sha256'],'stage_plan_sha256':results,'source_only':True,'released':False,'case_frames':8,'PNG_decoded':False,'IMU_samples_parsed':False,'GT_read':False,'missing_old_loader_candidates':len(missing)}))
if __name__=='__main__':main()
