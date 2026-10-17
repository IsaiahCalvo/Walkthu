"""MIT. Small-source freeze only. Cached tool/header identities are inherited, not freshly rehashed here."""
import ast,hashlib,json,re
from pathlib import Path
H=Path(__file__).resolve().parent;OLD=H.parent;ROOT=Path('/workspace/scratch/indoor-runtime')
def pin(p):
 p=Path(p);b=p.read_bytes();return {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest(),'realpath':str(p.resolve())}
for p in H.glob('*.py'):ast.parse(p.read_bytes())
local={str(p):pin(p)for p in H.iterdir()if p.is_file()and p.name not in ['source-plan.json','smoke-plan.json']}
old_inputs=[*sorted((OLD/'include').iterdir()),*[OLD/'prepared'/n for n in ['backend.cpp','frontend.cpp','inputs.cmake','residual_integration.h']],OLD/'src/backend_batch.inc',OLD/'src/NativeBatch.java',OLD/'src/jni.cpp',OLD/'full-build/CMakeLists.txt',OLD/'long-profile-v1/post-analysis/native-proof.ts']
local.update({str(p):pin(p)for p in old_inputs if p.is_file()})
parent=OLD/'full-build/plan.json';parentBytes=parent.read_bytes();assert hashlib.sha256(parentBytes).hexdigest()=='f3fa55029368a713337d92d571bab380a8824da5961853ee1676e5741e7c11bb';full=json.loads(parentBytes)
source={'schema':'walkthu-native-prebackend-frontend-v2-source/v1','released':False,'pins':local,'original_full_parent':{'path':str(parent),'sha256':hashlib.sha256(parentBytes).hexdigest()},'old_ABI1_mutated':False,'math_changed':False,'compiled':False,'NDK_or_GNU_object_reuse_admitted':False,'separate_class':'org.walkthu.nativebasalt.NativeBatchV2','separate_library':'libwalkthu_basalt_batch_v2.so','native_runtime_contract':'walkthu-native-jni-batch/v2','future_app_capability_admission_required':True}
(H/'source-plan.json').write_text(json.dumps(source,indent=2)+'\n')
# Tools/CRT/compiler/header pins remain exact inherited declarations. The future
# bounded runner verifies live bodies before/after; no tool/SDK execution here.
files={**full['source'],**full['candidate_source_tool_platform_closure'],**local,str(parent):pin(parent),str(H/'source-plan.json'):pin(H/'source-plan.json')}
oldSmoke=json.loads((OLD/'smoke-plan.json').read_bytes());files.update(oldSmoke['source_and_tools']);files.update(local)
dep=json.loads(Path('/workspace/scratch/native-basalt-jni-external/gnu-dependency-completion-v1/receipt.json').read_bytes());files.update(dep['measured_header_closure'])
post=json.loads((OLD/'long-profile-v1/post-analysis/plan.json').read_bytes());files.update({p['path']:{k:p[k]for k in ['bytes','sha256','realpath']}for p in post['pins']})
crypto=ROOT/'node_modules/crypto-js'
for p in [*crypto.glob('*.js'),crypto/'package.json',crypto/'LICENSE']:
 if p.is_file():files[str(p)]=pin(p)
LLVM=Path('/workspace/scratch/android-local-apk-delivery/tools/android-ndk-r27b/toolchains/llvm/prebuilt/linux-x86_64');JDK=Path('/workspace/scratch/walkthu-android-stage-b/tools/unpack-OpenJDK17U-jdk_x64_linux_hotspot_17/jdk-17.0.20.1+1');JSON=Path('/workspace/scratch/basalt-runtime-external/deps/json-extracted/json-3.11.3/include')
python=full['python'];node=post['tools']['node']['path'];es=post['tools']['esbuild']['path'];tsc=post['tools']['tsc']['path'];reaper=oldSmoke['reaper']
def cmd(name,args):return {'name':name,'argv':[str(x)for x in args],'cap_s':160}
inc=['-I@OUT@/prepared/include','-I@OUT@/prepared','-I'+str(H),'-I'+str(JSON),'-I@OUT@']
commands=[cmd('prepare-v2-sources',[python,'-B',H/'prepare.py','--output','@OUT@/prepared']),cmd('java-declarations',[JDK/'bin/javac','-J-Xmx128m','-J-XX:MaxMetaspaceSize=128m','-J-XX:CompressedClassSpaceSize=64m','-J-XX:ReservedCodeCacheSize=64m','-J-XX:+UseSerialGC','-J-XX:ActiveProcessorCount=1','-h','@OUT@','-d','@OUT@',H/'NativeBatchV2.java']),cmd('host-control-compile',['/usr/bin/c++','-std=c++17','-O0','-pthread',*inc,H/'controls.cpp','-o','@OUT@/contract-controls','-ldl','-MD','-MF','@OUT@/host-controls.d']),cmd('host-controls',['@OUT@/contract-controls'])]
for abi,triple in [('x86_64','x86_64-linux-android'),('arm64','aarch64-linux-android')]:
 for name,path in [('jni',H/'jni_v2.cpp'),('witness',H/'ndk_syntax.cpp')]:commands.append(cmd(abi+'-'+name,[LLVM/'bin'/(triple+'24-clang++'),'-std=c++17','-O0','-fPIC','-fexceptions',*inc,'-c',path,'-o','@OUT@/'+abi+'-'+name+'.o','-MD','-MF','@OUT@/'+abi+'-'+name+'.d']))
commands.extend([cmd('bundle-proof-controls',[es,H/'proof-controls.ts','--bundle','--platform=node','--target=node22','--alias:crypto-js/sha256='+str(crypto/'sha256.js'),'--outfile=@OUT@/proof-controls.cjs']),cmd('proof-controls',[node,'--max-old-space-size=256','--test','--test-reporter=tap','@OUT@/proof-controls.cjs']),cmd('proof-source-types',[node,'--max-old-space-size=384',tsc,'--noEmit','--strict','--skipLibCheck','--target','ES2022','--module','ESNext','--moduleResolution','Bundler','--lib','ES2022,DOM','--typeRoots',post['nodeTypeRoots'],'--types','node',H/'proof-controls.ts']),cmd('portable-proof-ES2017-types',[node,'--max-old-space-size=384',tsc,'--noEmit','--strict','--skipLibCheck','--target','ES2017','--module','ESNext','--moduleResolution','Bundler','--lib','ES2022,DOM',H/'proof.ts'])])
plan={'schema':'walkthu-native-v2-contract-plan/v1','status':'UNRELEASED-source-only','whole_cap_s':180,'work_cap_s':170,'python':python,'source_root':str(H),'source_and_tools':files,'reaper':reaper,'commands':commands,'authored_controls':25,'proof_controls':30,'cpu':0,'forecast_additional_bytes':512*1024**2,'forecast_is_not_quota':True,'output_cap_bytes':32*1024**2,'no_android_or_estimator_execution':True,'full_backend_build_authorized':False,'cached_header_and_tool_body_hashes_refreshed_during_this_freeze':False,'live_source_tool_and_actual_depfile_reconciliation_required_at_execution':True}
(H/'smoke-plan.json').write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'source_plan_sha256':pin(H/'source-plan.json')['sha256'],'smoke_plan_sha256':pin(H/'smoke-plan.json')['sha256'],'small_source_pins':len(local),'expected_total_pins':len(files),'commands':len(commands),'authored_CPP_controls':25,'authored_TS_controls':30,'executed':False,'compiled':False}))
