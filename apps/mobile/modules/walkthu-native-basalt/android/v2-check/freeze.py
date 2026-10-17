# SPDX-License-Identifier: MIT
"""Source/metadata-only API plan. Cached bodies are verified during a later lease."""
from pathlib import Path
import hashlib,json
HERE=Path(__file__).resolve().parent
MODULE=HERE.parents[1]
def pin(p):
 p=Path(p);return {'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
prior=json.loads((MODULE/'api-check/owner-v2-api-remaining-plan.json').read_text())
a=next(x['argv'] for x in prior['commands'] if x['label']=='compile-real-api-missing')
idx=a.index('org.jetbrains.kotlin.cli.jvm.K2JVMCompiler');compiler=a[:idx+1]
cp=[p for p in a[a.index('-classpath')+1].split(':') if '/tmp/walkthu-native-basalt-android-host-external/' not in p and '{OUT}' not in p]
stdlib=next(p for p in cp if '/kotlin-stdlib/' in p)
kt=MODULE/'android/src/main/java/expo/modules/walkthunativebasalt';jdir=MODULE/'android/src/main/java/org/walkthu/nativebasalt'
java=a[0];javac=str(Path(java).parent/'javac');py='/opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python3.12'
steps=[{'label':'source-controls','cap_s':10,'argv':[py,'-B',str(HERE/'source_controls.py')]},
 {'label':'compile-contract-controls','cap_s':90,'argv':compiler+['-jvm-target','17','-no-stdlib','-no-reflect','-classpath',stdlib,'-d','{OUT}/contract',str(kt/'NativeV2Contract.kt'),str(HERE/'NativeV2ContractControls.kt')]},
 {'label':'contract-controls','cap_s':10,'argv':[java,'-Xmx128m','-cp','{OUT}/contract:'+stdlib,'expo.modules.walkthunativebasalt.NativeV2ContractControlsKt']}]
for case in ['missing','injected']:
 steps.append({'label':'javac-'+case,'cap_s':10,'argv':[javac,'-J-Xmx128m','-d','{OUT}/'+case+'/constants','{OUT}/'+case+'/BuildConfig.java',str(jdir/'NativeBatch.java'),str(jdir/'NativeBatchV2.java')]})
 steps.append({'label':'compile-real-api-'+case,'cap_s':100,'argv':compiler+['-jvm-target','17','-no-stdlib','-no-reflect','-classpath',':'.join(cp)+':{OUT}/'+case+'/constants','-d','{OUT}/'+case+'/module']+[str(p) for p in sorted(kt.glob('*.kt'))]})
inputs={}
known=prior['inputs']
smoke=json.loads((MODULE.parents[3]/'experiments/native-basalt-jni/frontend-witness-v2/smoke-plan.json').read_text())['source_and_tools']
for p in [py,java,javac]+compiler[compiler.index('-cp')+1].split(':')+cp:
 meta=known.get(p) or smoke.get(p)
 if meta is None: raise RuntimeError('missing prior exact cached tool metadata: '+p)
 inputs[p]={'realpath':meta.get('realpath',str(Path(p).resolve())),'bytes':meta['bytes'],'sha256':meta['sha256']}
for p in list((MODULE/'android/src').rglob('*'))+list(HERE.iterdir())+[MODULE/'android/build.gradle',MODULE/'expo-module.config.json',MODULE/'api-check/owner-v2-api-remaining-plan.json']:
 if p.is_file() and p.name!='plan.json':inputs[str(p)]=pin(p)
plan={'schema':'walkthu-native-v2-android-api-plan/v1','status':'UNRELEASED source-only; no Kotlin/Java/Android execution yet','receipt_schema':'walkthu-native-v2-android-api-result/v1','module_root':str(MODULE),'cpu':0,'whole_cap_s':360,'work_cap_s':340,'owned_rss_bytes':1610612736,'physical_estimate_bytes':1610612736,'memory_scope':'1.5GiB sampled own physical RSS cap/forecast; Java Xmx768MiB is not a complete memory bound','tmp_reserve_bytes':536870912,'overlay_reserve_bytes':134217728,'output_cap_bytes':16777216,'commands':steps,'inputs':inputs,'build_config_fields':['NATIVE_BASALT_ARM64_SHA256','NATIVE_BASALT_X86_64_SHA256','NATIVE_BASALT_SOURCE_RECEIPT_SHA256','NATIVE_BASALT_V2_ARM64_SHA256','NATIVE_BASALT_V2_X86_64_SHA256','NATIVE_BASALT_V2_SOURCE_RECEIPT_SHA256','NATIVE_BASALT_V2_RUNTIME_PROOF_SHA256'],'counts':{'source_methods':12,'pure_contract_checks':35,'real_API_compiler_scenarios':2,'Java_facades':2},'outer':'Pinned Python -B run.py; foreground time -p/taskset0; independent TERM370/KILL5 last resort. Actual tool0/wall and known PID/PGabsence plus manual post-resource observation required.','runtime_scope':'Real cached Android36/Expo/RN source compilation only. No library load, Service start, Binder runtime, geometry or physical qualification.'}
output=HERE/'plan.json';output.write_text(json.dumps(plan,indent=2,sort_keys=True)+'\n');print(json.dumps({'released':False,'plan_sha256':hashlib.sha256(output.read_bytes()).hexdigest(),'inputs':len(inputs),'commands':len(steps)}))
