"""MIT. Source/tool inventory and exact prospective commands; never executes a compiler."""
from pathlib import Path
import hashlib,json,re,sys
H=Path(__file__).resolve().parent;ROOT=H.parent
NDK=Path('/workspace/scratch/android-local-apk-delivery/tools/android-ndk-r27b');LLVM=NDK/'toolchains/llvm/prebuilt/linux-x86_64'
CMAKE=Path('/workspace/scratch/android-local-apk-delivery/tools/cmake-3.31.6/bin/cmake');NINJA=CMAKE.parent/'ninja'
JDK=Path('/workspace/scratch/walkthu-android-stage-b/tools/unpack-OpenJDK17U-jdk_x64_linux_hotspot_17/jdk-17.0.20.1+1')
def pin(path):
 p=Path(path);d=hashlib.sha256()
 with p.open('rb')as f:
  for b in iter(lambda:f.read(1024**2),b''):d.update(b)
 return {'bytes':p.stat().st_size,'sha256':d.hexdigest(),'realpath':str(p.resolve())}
def main():
 vars=dict(re.findall(r'set\((\w+) "([^"]+)"\)',(ROOT/'prepared/inputs.cmake').read_text()));vars.update(WB_PREPARED=str(ROOT/'prepared'),WB_DEPS=vars['WB_CACHE']+'/deps')
 def expand(s):
  for k,v in vars.items():s=s.replace('${'+k+'}',v)
  if '${'in s:raise ValueError('unresolved-source-variable:'+s)
  return s
 cm=(ROOT/'CMakeLists.txt').read_text();math=[expand(s)for s in re.findall(r'"([^"]+)"',re.search(r'set\(WB_MATH(.*?)\)\n',cm,re.S)[1])]
 if len(math)!=14 or len(set(math))!=14:raise ValueError('actual-fourteen-math-TUs')
 # Both platforms rebuild these sources. No archive/PIC/ABI identity is borrowed.
 source={str(p):pin(p)for p in ROOT.rglob('*')if p.is_file()and not {'results','__pycache__'}.intersection(p.relative_to(ROOT).parts)and p.name!='plan.json'and not p.name.endswith('-plan.json')}
 candidates={}
 def add(p):
  p=Path(p)
  if p.is_file():candidates[str(p)]=pin(p)
 def tree(p):
  p=Path(p)
  if not p.is_dir():raise ValueError('required-source-root-missing:'+str(p))
  for q in sorted(p.rglob('*')):
   if q.is_file():add(q)
 for raw in json.loads((ROOT/'cached-inputs.json').read_bytes())['files']:add(raw)
 for p in math:add(p)
 cache=Path(vars['WB_CACHE']);deps=cache/'deps'
 roots=[cache/'source/include',cache/'headers/include',Path(vars['WB_CONT']),Path(vars['WB_INCREMENTAL_PORT'])/'include',Path(vars['WB_WASM_PORT'])/'include',Path(vars['WB_FRONT_PORT'])/'port/include',Path(vars['WB_FRONT_PORT'])/'detector-port',Path('/workspace/scratch/basalt-geometric-residual-observer-external/backend-v1/port'),Path('/workspace/scratch/basalt-incremental-support-external/port'),Path(vars['WB_REPO_ROOT'])/'experiments/basalt-vio-wasm/shim']
 roots += [deps/x for x in ['eigen-extracted/eigen-5.0.1/Eigen','eigen-extracted/eigen-5.0.1/unsupported/Eigen','sophus-extracted/Sophus-1.24.6/sophus','cereal-extracted/cereal-1.3.2/include','json-extracted/json-3.11.3/include','magic_enum-extracted/magic_enum-0.9.7/include','fmt-extracted/fmt-11.1.4/include']]
 for p in roots:tree(p)
 add(deps/'fmt-extracted/fmt-11.1.4/src/format.cc')
 for p in [Path(vars['WB_REPO_ROOT'])/'experiments/basalt-incremental-support/diagnostics.h',Path(vars['WB_REPO_ROOT'])/'experiments/basalt-runtime/authored/common.h']:add(p)
 # Complete NDK platform/C++ headers and selected x86_64 link sysroot are pinned
 # before later preprocessing. Actual depfiles must be a subset; a new header
 # cannot silently enter through an inherited path or another host checkout.
 for p in [NDK/'build/cmake',LLVM/'sysroot/usr/include',LLVM/'lib/clang/18/include',LLVM/'sysroot/usr/lib/x86_64-linux-android/24']:
  tree(p)
 for p in [NDK/'source.properties',LLVM/'sysroot/usr/lib/x86_64-linux-android/libc++_shared.so',LLVM/'sysroot/usr/lib/x86_64-linux-android/libc++_static.a',LLVM/'sysroot/usr/lib/x86_64-linux-android/libc++abi.a']:
  if not p.exists():raise ValueError('NDK-runtime-link-input-missing:'+str(p))
  add(p)
 for p in [LLVM/'lib/clang/18/lib/linux/libclang_rt.builtins-x86_64-android.a',LLVM/'lib/clang/18/lib/linux/x86_64/libunwind.a',LLVM/'sysroot/usr/lib/x86_64-linux-android/libcompiler_rt-extras.a']:
  if not p.is_file():raise ValueError('selected-NDK-runtime-input-missing:'+str(p))
  add(p)
 # Record current GNU14 declarations/CRT and runtime candidates independently
 # from the older archive provenance; nothing from that archive is linked.
 for p in Path('/usr/include/c++').iterdir():
  if p.is_dir():tree(p)
 for gcc in Path('/usr/lib/gcc/x86_64-linux-gnu').iterdir():
  if not gcc.is_dir():continue
  for p in sorted(gcc.iterdir()):
   if p.is_file()and (p.suffix in ['.o','.a','.so'] or p.name in ['collect2','lto-wrapper','cc1plus']):add(p);add(p.resolve())
 for name in ['libstdc++.so.6','libgcc_s.so.1','libc.so.6','libm.so','libm.so.6','libmvec.so.1','libdl.a','libdl.so.2','libpthread.so.0','ld-linux-x86-64.so.2','crt1.o','Scrt1.o','crti.o','crtn.o','libc.so','libc_nonshared.a']:
  p=Path('/usr/lib/x86_64-linux-gnu')/name
  if p.is_file():add(p);add(p.resolve())
 # GNU system-header candidate union from actual previous native depfiles. This
 # is explicitly preliminary: discover the new host closure before compilation.
 depfiles=list(Path('/workspace/scratch/basalt-vio-incremental-external').glob('native-dependency-*.d'))+list(Path('/workspace/scratch/basalt-incremental-support-external/build').glob('native-*.d'))
 for p in depfiles:
  add(p)
  for raw in p.read_text().replace('\\\n',' ').split()[1:]:
   q=Path(raw)
   if str(q).startswith(('/usr/include/','/usr/lib/gcc/')):add(q)
 for p in [CMAKE,NINJA,Path(sys.executable).resolve(),JDK/'bin/javac',JDK/'bin/java',JDK/'lib/modules',LLVM/'bin/clang++',LLVM/'bin/x86_64-linux-android24-clang++',LLVM/'bin/ld.lld',LLVM/'bin/llvm-ar',LLVM/'bin/llvm-ranlib',LLVM/'bin/llvm-readelf',Path('/usr/bin/c++'),Path('/usr/bin/ld'),Path('/usr/bin/as')]:add(p);add(p.resolve())
 for p in Path('/usr/lib/gcc/x86_64-linux-gnu').glob('*/cc1plus'):add(p)
 # Prior successful smoke pins remain evidence, not a substitute for full link.
 prior=ROOT/'results/contract-smoke-fbd2-v2/receipt.json';add(prior)
 add(Path(vars['WB_REPO_ROOT'])/'experiments/go-webview-vio-bridge/reaping.py')
 common=['-G','Ninja','-DCMAKE_MAKE_PROGRAM='+str(NINJA),'-DCMAKE_EXPORT_COMPILE_COMMANDS=ON','-DCMAKE_BUILD_TYPE=Release','-DCMAKE_CXX_FLAGS=','-DCMAKE_CXX_FLAGS_RELEASE=-O1 -DNDEBUG','-DCMAKE_EXE_LINKER_FLAGS=','-DCMAKE_SHARED_LINKER_FLAGS=']
 commands={
  'ndk_configure':[str(CMAKE),'-S',str(H),'-B','@OUT@/ndk',*common,'-DCMAKE_TOOLCHAIN_FILE='+str(NDK/'build/cmake/android.toolchain.cmake'),'-DANDROID_ABI=x86_64','-DANDROID_PLATFORM=android-24','-DANDROID_STL=c++_shared','-DWB_JNI_HEADER_DIR=@OUT@/jni'],
  'ndk_serial_build':[str(CMAKE),'--build','@OUT@/ndk','--parallel','1','--target','walkthu_basalt_jni','--','-d','keepdepfile'],
  'ndk_inspect':[str(Path(sys.executable).resolve()),'-B',str(H/'inspect_elf.py'),'--platform','android','@OUT@/ndk/actual-ndk/libwalkthu_basalt_jni.so'],
  'host_configure':[str(CMAKE),'-S',str(H),'-B','@OUT@/host',*common,'-DCMAKE_CXX_COMPILER=/usr/bin/c++','-DCMAKE_EXE_LINKER_FLAGS=-Wl,-Map=@OUT@/host-link.map,--trace'],
  'host_serial_build':[str(CMAKE),'--build','@OUT@/host','--parallel','1','--target','walkthu_basalt_host','--','-d','keepdepfile'],
  'host_inspect':[str(Path(sys.executable).resolve()),'-B',str(H/'inspect_elf.py'),'--platform','gnu-host','@OUT@/host/walkthu_basalt_host'],
  'host_future_consumer':['@OUT@/host/walkthu_basalt_host','@FROZEN_CASE_PATH@','@FROZEN_CASE_SHA256@','@OWNED_0700_MODEL_PARENT@']}
 # Reuse actual javac signature recipe; no handwritten JNI header.
 smoke=json.loads((ROOT/'smoke-plan.json').read_bytes());commands['javac_header']=next(j['argv']for j in smoke['commands']if j['name']=='java-declarations')
 commands['javac_header']=[v.replace('@OUT@','@OUT@/jni')for v in commands['javac_header']]
 result={'schema':'walkthu-native-basalt-full-build-plan/v1','released':False,'execution_ready':False,'status':'source-and-command-preparation-only','python':str(Path(sys.executable).resolve()),'math_translation_units':math,'math_TU_count':14,'source':source,'candidate_source_tool_platform_closure':candidates,'commands':commands,
 'execution_requirements':['Explicit root lease and fresh combined memory/disk admission','Use existing proven subreaper, .5s resource sampling and whole-stage supervisor; no source-only plan is an execution receipt','Full source/tool pins before/after; fixed sanitized compiler environment; no CPATH/LIBRARY_PATH/LD_PRELOAD injection','Capture exact compile_commands and dependency-only preprocessor closure for every actual TU before compiling; reject any unpinned input and freeze an explicit amendment if needed','No unknown host system header admitted from preliminary union; GNU host closure is independently measured','No concurrent full host/NDK/math/guest build; separate phase receipts and groups/children absent','Generate javac header under declared phase, compare five symbols with src/NativeBatch.java, preserve header hash','Strict actual link/ELF inspection; definitions exactly11public Android symbols and real TLS segment; no legacy wrapper exports','Freeze actual public/authored case, raw-to-grid derivation, calibration/config/processing hashes/clock/frame scope before host execution; no fixture or physical model guesses'],
 'prospective_limits':{'ndk_compile_link_inspect_whole_s':1800,'host_compile_link_inspect_whole_s':1800,'host_execution_separate_whole_s':120,'host_execution_released':False,'cleanup_and_publication_included':True,'serial_build_jobs':1,'cpu':0,'additional_resident_forecast_bytes':4*1024**3,'forecast_is_not_quota_or_measured_HWM':True,'compiler_virtual_limit_bytes':6*1024**3,'virtual_is_not_RSS':True,'shared_conservative_stop_bytes':15*1024**3,'sample_interval_s':.5,'OOM_delta_must_be_zero':True,'output_cap_bytes_per_platform':192*1024**2,'overlay_reserve_bytes':128*1024**2,'tmp_reserve_bytes':512*1024**2,'no_compiler_RSS_HWM_yet':True},
 'reuse':{'cached_NDK_tools_only':True,'WASM_321a_objects_reused':False,'GNU_thirteen_math_archive_reused':False,'reason':'Old GNU archive has distinct tool/build/header provenance including stock TBB dependency candidates. Reuse needs independent per-TU ABI/preprocessing proof; initial recipe rebuilds actual sources.'},
 'separate_identities':{'Android':'new NDK x86_64 ELF/JNI image; link inspection is not Android execution','GNU_host':'new GNU/Linux executable with same pinned math/glue and typed C ABI, excludes JNI/Android log; no Android parity claim','scope':'caller-owned paired derived IMU grid; raw asynchronous accel/gyro clocks and derivation must be retained externally','hardware_camera_model_accuracy':None,'Android_private_Service_attestation':None,'full_rank_observability':None,'tracking_qualification':None},'known_pending':['No full NDK math/frontend compile or link performed','No GNU host consumer compilation or actual case execution yet','Tool/runtime closure must be reconciled against actual depfiles/link map, not only candidate roots','Host executable self-identity via dladdr is source-supported but actual result is not yet observed','No mounted Android Service, JNI consumer or Binder transport; private-process abort isolation remains a future integration requirement','NDK .so cannot execute on GNU host; Android runtime/hardware requires a separate future gate']}
 dest=H/'plan.json';dest.write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'plan':str(dest),'sha256':pin(dest)['sha256'],'math_TUs':14,'source_leaves':len(source),'candidate_closure_leaves':len(candidates),'released':False,'compiled':False}))
if __name__=='__main__':main()
