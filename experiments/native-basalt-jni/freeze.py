"""MIT. Hash source/tools and write a prospective contract plan, no compiler/import execution."""
from pathlib import Path
import hashlib,json,sys
H=Path(__file__).resolve().parent
NDK=Path('/workspace/scratch/android-local-apk-delivery/tools/android-ndk-r27b/toolchains/llvm/prebuilt/linux-x86_64')
JDK=Path('/workspace/scratch/walkthu-android-stage-b/tools/unpack-OpenJDK17U-jdk_x64_linux_hotspot_17/jdk-17.0.20.1+1')
def pin(p):
 p=Path(p);h=hashlib.sha256()
 with p.open('rb')as f:
  for b in iter(lambda:f.read(1048576),b''):h.update(b)
 return {'bytes':p.stat().st_size,'sha256':h.hexdigest(),'realpath':str(p.resolve())}
def main():
 files={str(p):pin(p)for p in H.rglob('*')if p.is_file()and p.name!='smoke-plan.json'and not {'__pycache__','results','full-build'}.intersection(p.relative_to(H).parts)}
 for raw in json.loads((H/'cached-inputs.json').read_bytes())['files']:files[raw]=pin(raw)
 reaper=Path('/workspace/scratch/indoor-runtime/experiments/go-webview-vio-bridge/reaping.py');files[str(reaper)]=pin(reaper)
 jsonroot=Path('/workspace/scratch/basalt-runtime-external/deps/json-extracted/json-3.11.3/include')
 for p in jsonroot.rglob('*.hpp'):files[str(p)]=pin(p)
 host=Path('/usr/bin/c++');python=Path(sys.executable).resolve()
 tools=[host,host.resolve(),python,JDK/'bin/javac',JDK/'bin/java',JDK/'lib/modules',NDK/'bin/clang++',(NDK/'bin/clang++').resolve(),NDK/'sysroot/usr/include/jni.h']
 for triple in ['x86_64-linux-android','aarch64-linux-android']:tools.append(NDK/'bin'/(triple+'24-clang++'))
 tools.extend(Path('/usr/lib/gcc/x86_64-linux-gnu').glob('*/cc1plus'))
 for p in tools:files[str(p)]=pin(p)
 def command(name,argv,cap=160):return {'name':name,'argv':[str(s)for s in argv],'cap_s':cap}
 cmds=[command('host-control-compile',[host,'-std=c++17','-O0','-pthread','-I'+str(H/'include'),H/'controls/contract.cpp','-o','@OUT@/contract-controls']),command('host-controls',['@OUT@/contract-controls'],30),
  command('java-declarations',[JDK/'bin/javac','-J-Xmx128m','-J-XX:MaxMetaspaceSize=128m','-J-XX:CompressedClassSpaceSize=64m','-J-XX:ReservedCodeCacheSize=64m','-J-XX:+UseSerialGC','-J-XX:ActiveProcessorCount=1','-h','@OUT@','-d','@OUT@',H/'src/NativeBatch.java'])]
 for abi,triple in [('x86_64','x86_64-linux-android'),('arm64','aarch64-linux-android')]:
  compiler=NDK/'bin'/(triple+'24-clang++')
  for name,source in [('jni',H/'src/jni.cpp'),('model',H/'controls/model_syntax.cpp')]:
   cmds.append(command(abi+'-'+name,[compiler,'-std=c++17','-O0','-fPIC','-fexceptions','-I'+str(H/'include'),'-I'+str(jsonroot),'-I@OUT@','-c',source,'-o','@OUT@/'+abi+'-'+name+'.o','-MD','-MF','@OUT@/'+abi+'-'+name+'.d']))
 p={'schema':'walkthu-native-jni-contract-plan/v1','status':'prospective-source-only-no-CPU-lease','whole_cap_s':180,'work_cap_s':170,'cleanup_publication_reserve_s':10,'python':str(python),'source_root':str(H),'source_and_tools':files,'reaper':{'path':str(reaper),'sha256':files[str(reaper)]['sha256']},'commands':cmds,'authored_controls':(H/'controls/contract.cpp').read_text().count('check("'),'cpu':0,'forecast_additional_bytes':512*1024**2,'forecast_is_not_quota':True,'sampled_conservative_limit_bytes':15*1024**3,'compiler_virtual_address_limit_bytes':2*1024**3,'compiler_virtual_address_is_not_RSS':True,'output_cap_bytes':32*1024**2,'overlay_reserve_bytes':128*1024**2,'no_android_or_estimator_execution':True,'full_backend_build_authorized':False,'actual_NDK_dependency_inventory':'depfiles emitted by the prospective object commands; full backend header closure and ELF link unmeasured','success_scope':'host-authored-contracts plus actual JNI/model object compilation for two Android targets, not tracking/Android execution/physical calibration/parity/performance'}
 path=H/'smoke-plan.json';path.write_text(json.dumps(p,indent=2)+'\n');print(json.dumps({'plan':str(path),'sha256':pin(path)['sha256'],'source_and_tools':len(files),'authored_controls':p['authored_controls'],'commands':len(cmds),'executed':False}))
if __name__=='__main__':main()
