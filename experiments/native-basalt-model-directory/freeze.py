#!/usr/bin/env python3
"""Source-only pure-JVM plan using cached API-tool metadata; never runs a tool."""
import hashlib,json
from pathlib import Path
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
MODULE=ROOT/'apps/mobile/modules/walkthu-native-basalt'
API=MODULE/'android/v2-check'
prior=json.loads((API/'plan.json').read_bytes())
command=next(x['argv']for x in prior['commands']if x['label']=='compile-contract-controls')
index=command.index('org.jetbrains.kotlin.cli.jvm.K2JVMCompiler')
compiler=[('-Xmx256m'if x=='-Xmx768m'else x)for x in command[:index+1]]
java=compiler[0]
stdlib=command[command.index('-classpath')+1]
helper=MODULE/'android/src/main/java/expo/modules/walkthunativebasalt/ModelDirectory.kt'
def pin(path):
 p=Path(path);b=p.read_bytes();return {'realpath':str(p.resolve()),'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
inputs={}
for path in [java,*compiler[compiler.index('-cp')+1].split(':'),stdlib]:
 inputs[path]=prior['inputs'][path]
for path in [helper,HERE/'ModelDirectoryControls.kt',HERE/'runner_controls.py',HERE/'freeze.py',API/'run.py',API/'verification.py']:
 inputs[str(path)]=pin(path)
plan={'schema':'walkthu-native-model-directory-pure-JVM-plan/v1','status':'UNRELEASED-no-tool-or-Android-execution',
 'receipt_schema':'walkthu-native-model-directory-pure-JVM-result/v1','module_root':str(MODULE),
 'cpu':2,'whole_cap_s':150,'work_cap_s':130,'owned_rss_bytes':805306368,'physical_estimate_bytes':805306368,
 'memory_scope':'768MiB sampled own physical forecast/cap; JVM Xmx256MiB is not complete process memory bound',
 'tmp_reserve_bytes':536870912,'overlay_reserve_bytes':134217728,'output_cap_bytes':4194304,
 'build_config_fields':[],'inputs':inputs,'commands':[
 {'label':'compile-production-File-helper-controls','cap_s':90,'argv':compiler+['-jvm-target','17','-no-stdlib','-no-reflect','-classpath',stdlib,'-d','{OUT}/model-directory',str(helper),str(HERE/'ModelDirectoryControls.kt')]},
 {'label':'production-File-helper-controls','cap_s':10,'argv':[java,'-Xmx64m','-cp','{OUT}/model-directory:'+stdlib,'expo.modules.walkthunativebasalt.ModelDirectoryControlsKt','{OUT}']}],
 'counts':{'pure_JVM_filesystem_cases':12,'Android_API_compile_scenarios':0,'native_or_Service_tests':0},
 'runtime_scope':'Actual production File helper on host JVM only; Android chmod, ART, Service/Binder, JNI, clock and physical qualification remain untested.',
 'frozen_parent_runner':str(API/'run.py'),'parent_plan_metadata_sha256':hashlib.sha256((API/'plan.json').read_bytes()).hexdigest(),
 'source_only_cached_JAR_or_SDK_body_hashes_read':False}
out=HERE/'plan.json';out.write_text(json.dumps(plan,indent=2,sort_keys=True)+'\n');print(json.dumps({'status':plan['status'],'plan_path':str(out),'plan_sha256':hashlib.sha256(out.read_bytes()).hexdigest(),'expected_inputs':len(inputs)}))
