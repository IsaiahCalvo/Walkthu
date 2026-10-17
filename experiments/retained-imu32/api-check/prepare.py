"""MIT. Small source freeze; reuse sealed tool hashes, never run a compiler/SDK."""
from pathlib import Path
import ast,hashlib,json,sys,zipfile
H=Path(__file__).resolve().parent;R=Path('/workspace/scratch/indoor-runtime')
def digest(b):return hashlib.sha256(b).hexdigest()
def source(p):
 p=Path(p);b=p.read_bytes();return {'path':str(p),'realpath':str(p.resolve()),'bytes':len(b),'sha256':digest(b),'identity_basis':'current-small-source-body'}
jvm_path=R/'experiments/retained-imu32/jvm-plan.json';jvm_bytes=jvm_path.read_bytes();assert digest(jvm_bytes)=='99eb597994bf14ad0996a1417f28508c1a0793e93de7e9de805de667ca7b58de';jvm=json.loads(jvm_bytes)
api_path=R/'experiments/basalt-frontend-pipeline/native-worker-host/api-check/plan.json';prior=json.loads(api_path.read_bytes())
old=json.loads((R/'apps/mobile/modules/walkthu-indoor-capture/stage-d/plan.json').read_bytes())
base=jvm['commands'][0]['argv'];java=base[0];jars=base[base.index('-cp')+1].split(':');stdlib=next(x for x in jars if '/kotlin-stdlib-' in x)
prefix=prior['argvPrefix'];current_api=prefix[prefix.index('-classpath')+1].split(':')
old_api=next(x['argv']for x in old['commands']if x['label']=='compile-real-capture-broker-api')
classpath=old_api[old_api.index('-classpath')+1].split(':')
classpath=[stdlib if '/kotlin-stdlib/'in x else next(v for v in current_api if v.endswith('/platforms/android-36/android.jar'))if x.endswith('/platforms/android-36/android.jar')else next(v for v in current_api if '/expo-modules-core/'in v and v.endswith('/classes.jar'))if '/expo-modules-core/'in x and x.endswith('/classes.jar')else x for x in classpath]
# Current source closure, not the obsolete source paths in the historical recipe.
capture=R/'apps/mobile/modules/walkthu-indoor-capture/android/src/main/java/expo/modules/walkthuindoorcapture';broker=R/'apps/mobile/modules/walkthu-camera-handoff/android/src/main/java/expo/modules/walkthucamerahandoff'
sources=[capture/n for n in ['CaptureContracts.kt','RetainedImuBatch.kt','CameraCloseParticipation.kt','IndoorCaptureView.kt','WalkthuIndoorCaptureModule.kt']]+[broker/n for n in ['CameraHandoffCore.kt','WalkthuCameraHandoffModule.kt']]
sealed={x['path']:{**x,'identity_basis':'sealed-prior-receipt-hash-not-current-body-rehash'}for x in jvm['inputs']}
sealed.update({x['path']:{**x,'realpath':str(Path(x['path']).resolve()),'identity_basis':'sealed-prior-API-plan-hash-not-current-body-rehash'}for x in prior['inputs']if Path(x['path']).is_file()})
for p,d in old['inputs_sha256'].items():
 if Path(p).is_file()and p not in sealed:sealed[p]={'path':p,'realpath':str(Path(p).resolve()),'bytes':Path(p).stat().st_size,'sha256':d,'identity_basis':'historical-successful-API-recipe-hash-not-current-body-rehash'}
# JDK21 known runtime leaves and compiler jars are the exact just-passed JVM inputs.
tools=[Path(java),*[Path(x)for x in jars],*[Path(x)for x in classpath]]
tools.extend(Path(x['path'])for x in jvm['inputs']if '/usr/lib/jvm/'in x['path'])
inputs={}
for p in tools:
 q=sealed.get(str(p));assert q is not None, 'unsealed-tool:'+str(p)
 assert p.stat().st_size==q['bytes']and str(p.resolve())==q['realpath'],'metadata-drift:'+str(p)
 inputs[str(p)]=q
for p in sources+[H/'prepare.py',H/'run.py',jvm_path,api_path,R/'apps/mobile/modules/walkthu-indoor-capture/stage-d/plan.json',R/'apps/mobile/modules/walkthu-indoor-capture/android/build.gradle',R/'apps/mobile/modules/walkthu-camera-handoff/android/build.gradle']:
 inputs[str(p)]=source(p)
resource_helper=source(R/'docs/research/indoor-final-gate-v12/resource_watch.py');reaper=source(R/'experiments/go-webview-vio-bridge/reaping.py');python=source(Path('/usr/bin/python3'));python['identity_basis']='explicit-system-interpreter-body-hash'
for x in [resource_helper,reaper,python]:inputs[x['path']]=x
presence=[]
for p in classpath:
 wanted=[]
 if p.endswith('/android.jar'):wanted=['android/hardware/SensorEventCallback.class','android/hardware/SensorAdditionalInfo.class','android/hardware/camera2/TotalCaptureResult.class']
 elif '/expo-modules-core/'in p:wanted=['expo/modules/kotlin/AppContext.class','expo/modules/kotlin/views/ExpoView.class','expo/modules/kotlin/modules/Module.class','expo/modules/kotlin/modules/ModuleDefinitionBuilder.class']
 elif 'camera-core-'in p:wanted=['androidx/camera/core/ImageAnalysis.class','androidx/camera/core/resolutionselector/ResolutionSelector.class']
 elif 'camera-camera2-'in p:wanted=['androidx/camera/camera2/interop/Camera2Interop.class','androidx/camera/camera2/interop/Camera2CameraInfo.class']
 elif 'camera-view-'in p:wanted=['androidx/camera/view/PreviewView.class']
 if wanted:
  with zipfile.ZipFile(p)as z:assert all(x in z.namelist()for x in wanted),'real-API-class-missing:'+p
  presence.append({'path':p,'required':wanted,'source_preparation_read':'ZIP central-directory class names only; no JVM/Android execution'})
argv=[java,'-Xmx512m','-XX:ActiveProcessorCount=1','-cp',':'.join(jars),'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler','-jvm-target','17','-no-stdlib','-no-reflect','-classpath',':'.join(classpath),'-d','{output}/classes',*[str(p)for p in sources]]
plan={'schema':'retained-imu32-direct-current-Android-API-plan/v1','released':False,'source_root':str(R),'cpu':[1],'whole_cap_s':300,'compile_cap_s':240,'work_cap_s':270,'outer_TERM_s':305,'outer_KILL_after_s':2,'owned_reservation_bytes':1024**3,'output_cap_bytes':32*1024**2,'output_parent':'/tmp','output_name_prefix':'walkthu-retained-imu32-api-','python':python,'resource_helper':resource_helper,'reaper':reaper,'inputs':list(inputs.values()),'sources':[str(p)for p in sources],'command':{'label':'compile-current-capture-and-handoff-real-API','argv':argv},'required_output_classes':['classes/expo/modules/walkthuindoorcapture/'+x+'.class'for x in ['IndoorCaptureView','WalkthuIndoorCaptureModule','CaptureContractsKt','AckWindow','RetainedImuBatch','RetainedImuBatch$Delivery','CameraCloseParticipation']]+['classes/expo/modules/walkthucamerahandoff/'+x+'.class'for x in ['CameraHandoffCore','CameraHandoff','WalkthuCameraHandoffModule']],'API_class_presence':presence,'provenance':{'native_capture_source_commit':'42f663a7','passed_retained_JVM_plan_sha256':digest(jvm_bytes),'historical_API_recipe':str(R/'apps/mobile/modules/walkthu-indoor-capture/stage-d/plan.json'),'current_cached_API_recipe':str(api_path),'current_Expo_release_jar':next(x for x in classpath if '/expo-modules-core/'in x),'stale_historical_View_used':False,'SDK_API_stubs':False,'large_cached_Java_JAR_bodies_rehashed_during_preparation':False,'python_launcher_body_hashed_during_preparation':True},'scope':{'direct_Kotlin_API_compile':True,'JVM_sensor_or_module_execution':False,'unit_controls_repeated':False,'Gradle_or_install_or_download':False,'Android_execution':False,'nativeQualified':False,'physicalAccuracy':None,'complete_dynamic_DSO_closure':'unknown; known Java launcher/release/libjvm/modules identities only, no full OS attestation'},'admission':{'released':False,'plan_sha256':'FILL_AFTER_FREEZE','other_future_growth_bytes':'ROOT_EXACT_NONNEGATIVE_INTEGER'},'result_admission':'Requires source/tools pre+post guards, exact required production class files and actual compiler exit0, empty adopted children/group absent, receipt+terminal+stdout binding and actual outer exit0 within300s inclusive. Persisted timing fields are lower bounds. Any guard/timeout failure remains failed; no retries implicit.'}
for p in [H/'prepare.py',H/'run.py']:ast.parse(p.read_bytes())
(H/'plan.json').write_text(json.dumps(plan,indent=2)+'\n')
print(json.dumps({'plan_sha256':digest((H/'plan.json').read_bytes()),'source_count':len(sources),'input_count':len(inputs),'API_jars_checked_by_ZIP_metadata':len(presence),'large_cached_Java_JAR_body_hashes_performed':False,'python_launcher_body_hashed':True,'released':False}))
