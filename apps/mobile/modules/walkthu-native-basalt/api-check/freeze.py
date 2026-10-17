#!/usr/bin/env python3
"""Source/metadata freeze only; does not run a compiler or load JNI."""
import hashlib,json,pathlib
HERE=pathlib.Path(__file__).resolve().parent;MODULE=HERE.parent
LEGACY=pathlib.Path('/workspace/scratch/indoor-arcore-pose/apps/mobile/modules/walkthu-arcore-pose/api-check/continuation-plan.json')
JDK=pathlib.Path('/workspace/scratch/walkthu-android-stage-b/tools/unpack-OpenJDK17U-jdk_x64_linux_hotspot_17/jdk-17.0.20.1+1')
SDK='/workspace/scratch/android-local-apk-delivery/sdk/platforms/android-36/android.jar'
EXPO='/workspace/scratch/indoor-native-apk/node_modules/expo-modules-core/android/build/intermediates/compile_library_classes_jar/release/bundleLibCompileToJarRelease/classes.jar'
HEADER=pathlib.Path('/workspace/scratch/indoor-generic-cloud-selftest/experiments/native-basalt-jni/results/contract-smoke-fbd2-v2/org_walkthu_nativebasalt_NativeBatch.h')
REVIEWED=HEADER.parents[2]/'src/NativeBatch.java'
def sha(p):return hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
def main():
 original=json.loads(LEGACY.read_text())['commands'][0]['argv'];compiler=original[original.index('-cp')+1].split(':')
 old=original[original.index('-classpath')+1].split(':')
 api=[x for x in old if 'arcore-'not in x and not x.endswith('android.jar')and'expo-modules-core'not in x]+[SDK,EXPO]
 # No ARCore/CameraX/Google dependency is added to this module.
 sources=sorted(str(x)for x in (MODULE/'android/src/main/java').rglob('*.kt'))
 java=str(MODULE/'android/src/main/java/org/walkthu/nativebasalt/NativeBatch.java')
 core=[str(MODULE/'android/src/main/java/expo/modules/walkthunativebasalt'/x)for x in ['OwnerGate.kt','ProcessStat.kt','OperationDeadline.kt','LifecycleExit.kt','NativeLeaseGate.kt']]+[str(MODULE/'controls/NativeHostControls.kt'),str(MODULE/'controls/NativeLeaseControls.kt')]
 stdlib=next(x for x in compiler if '/kotlin-stdlib/'in x)
 kotlin=[str(JDK/'bin/java'),'-Xmx768m','-cp',':'.join(compiler),'org.jetbrains.kotlin.cli.jvm.K2JVMCompiler','-jvm-target','17','-no-stdlib','-no-reflect']
 commands=[{'label':'verification-controls','cap_s':10,'argv':['/workspace/scratch/rgbd-odometry-venv/bin/python',str(MODULE/'controls/VerificationControls.py')]},{'label':'source-controls','cap_s':10,'argv':['/workspace/scratch/rgbd-odometry-venv/bin/python',str(HERE/'source_controls.py')]},
  {'label':'publication-controls','cap_s':10,'argv':['/workspace/scratch/rgbd-odometry-venv/bin/python',str(MODULE/'controls/PublicationControls.py')]},
  {'label':'javac-exact-facade','cap_s':20,'argv':[str(JDK/'bin/javac'),'-J-Xmx256m','-h','{OUT}/headers','-d','{OUT}/java',java]},
  {'label':'compile-authored-core','cap_s':50,'argv':kotlin+['-classpath',stdlib,'-d','{OUT}/core']+core},
  {'label':'run-authored-core','cap_s':10,'argv':[str(JDK/'bin/java'),'-Xmx256m','-cp','{OUT}/core:'+stdlib,'expo.modules.walkthunativebasalt.NativeHostControlsKt']}]
 commands += [{'label':'run-authored-lease','cap_s':10,'argv':[str(JDK/'bin/java'),'-Xmx256m','-cp','{OUT}/core:'+stdlib,'expo.modules.walkthunativebasalt.NativeLeaseControlsKt']}]
 for variant in ['missing','injected']:
  commands += [{'label':'javac-'+variant+'-constants','cap_s':10,'argv':[str(JDK/'bin/javac'),'-J-Xmx128m','-d','{OUT}/'+variant+'/constants','{OUT}/'+variant+'/BuildConfig.java']},
   {'label':'compile-real-api-'+variant,'cap_s':75,'argv':kotlin+['-classpath',':'.join(api)+':{OUT}/java:{OUT}/'+variant+'/constants','-d','{OUT}/'+variant+'/module']+sources}]
 inputs={}
 files=[p for p in MODULE.rglob('*')if p.is_file()and p.name not in ['plan.json','source-plan.json']and '.git'not in p.parts]
 files += list((MODULE.parents[3]/'docs/research/native-basalt-android-host').rglob('*'))
 files += [pathlib.Path(x)for x in compiler+api]+[HEADER,REVIEWED,LEGACY,JDK/'bin/java',JDK/'bin/javac',JDK/'lib/modules',JDK/'lib/server/libjvm.so',JDK/'lib/libjava.so',JDK/'release',pathlib.Path('/usr/bin/timeout'),pathlib.Path('/workspace/scratch/rgbd-odometry-venv/bin/python')]
 for p in files:
  if p.is_file():inputs[str(p)]={'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha(p)}
 plan={'schema':'native-basalt-android-host-source-api-plan/v2','status':'frozen-unrun-awaiting-resource-lease','module_root':str(MODULE),
  'cpu':2,'whole_cap_s':300,'work_cap_s':280,'outer':'timeout --signal=TERM --kill-after=5s 295s; shell time -p',
  'owned_rss_bytes':1342177280,'physical_estimate_bytes':1610612736,'java_compiler_heap_bytes':805306368,
  'memory_scope':'sampled launcher plus owned descendants RSS; physical forecast additionally includes helper/kernel engineering margin, not a reservation',
  'tmp_reserve_bytes':536870912,'overlay_reserve_bytes':134217728,'output_cap_bytes':16777216,
  'counts':{'source_control_groups':5,'authored_verification_controls':4,'authored_core_controls':24,'authored_lease_controls':12,'authored_publication_controls':4,'java_header_comparisons':1,'android_expo_api_variants':2},
  'reviewed_generated_header_sha256':sha(HEADER),'reviewed_java_sha256':sha(REVIEWED),
  'runtime_scope':'JVM/source compilation only; no service, Binder, ELF, NDK, sensor or estimator execution',
  'commands':commands,'inputs':inputs}
 data=(json.dumps(plan,indent=2,sort_keys=True)+'\n').encode();(HERE/'plan.json').write_bytes(data)
 print(json.dumps({'plan_sha256':hashlib.sha256(data).hexdigest(),'inputs':len(inputs),'input_bytes':sum(v['bytes']for v in inputs.values()),'counts':plan['counts']}))
if __name__=='__main__':main()
