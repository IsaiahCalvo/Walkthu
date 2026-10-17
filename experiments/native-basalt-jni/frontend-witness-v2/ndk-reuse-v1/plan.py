"""MIT. Source/metadata-only NDK reuse planner. Never runs a compiler or hashes old object bodies."""
import argparse,ast,hashlib,json,re,shlex
from pathlib import Path
H=Path(__file__).resolve().parent;V2=H.parent
INDEX=Path('/workspace/scratch/indoor-basalt-native-quality/experiments/native-basalt-ndk-build/results/actual-x86_64/actual-object-index.json')
INDEX_SHA='98afd9f0dbef6c34602b0b3f88b4b2062a243c92ce146b8b563836019f95fa7f'
EVIDENCE_SHA='96f1a4ab1c72a14f7e6a957960189ec43946c58b456654b365f35e09f4c4cbda'
RECEIPT=Path('/workspace/scratch/native-basalt-ndk-build-external/a80ed8bc6930475f9143414f2b463b11/receipt.json')
RECEIPT_SHA='7200550802b4c6447ad251928730b14b9f25ca3465b569222f978d5a33982105'
def sha(b):return hashlib.sha256(b).hexdigest()
def pin(p):
 p=Path(p);b=p.read_bytes();return {'bytes':len(b),'sha256':sha(b),'realpath':str(p.resolve())}
def read(p,expected):
 b=Path(p).read_bytes()
 if sha(b)!=expected:raise ValueError('exact-actual-NDK-metadata-required')
 return json.loads(b)
for p in H.glob('*.py'):ast.parse(p.read_bytes())
idx=read(INDEX,INDEX_SHA);evidencePath=Path(idx['source_evidence_path']);evidence=read(evidencePath,EVIDENCE_SHA);receipt=read(RECEIPT,RECEIPT_SHA)
if evidence['status']!='passed-NDK-x86_64-build-and-static-ELF-inspection-only' or len(idx['actual_objects'])!=22:raise ValueError('actual-complete22-NDK-build')
contractPath=V2/'smoke-plan.json';contract=json.loads(contractPath.read_bytes());sourcePath=V2/'source-plan.json'
assert sha(contractPath.read_bytes())=='a8395e50d1725950c2224266100004f2274e9190908a25dec9bc38c818f86d29'
proofDir=V2/'results';proofs={'original_pending_receipt':proofDir/'contract-v2/pending-receipt.json','original_failed_tool':proofDir/'contract-v2/summary.json','completion_stage':proofDir/'metadata-completion-v1/stage-receipt.json','completion_outer':proofDir/'metadata-completion-v1/outer-receipt.json','completion_tool':proofDir/'metadata-completion-v1/summary.json'}
combined={name:{'path':str(path),**pin(path)}for name,path in proofs.items()}
assert combined['original_pending_receipt']['sha256']=='d78a442a920a5e5d95028eba3ddd5e190baa8701f9a9f089435a9535bd2805c5'
assert combined['completion_stage']['sha256']=='6a39b8db8729ffa1aebc5a388d5e693dce3ef9b4da60ecdc156ce3335b1d304c'
assert combined['completion_outer']['sha256']=='8360171c53cf8a89a79a7da40ab49a6e50abd06e433b137ddf8ae2362e236f59'
ROOT=Path('/workspace/scratch/indoor-runtime');helper=ROOT/'experiments/native-realtime-budget';imports=Path('/workspace/scratch/indoor-basalt-original-native-profile/experiments/basalt-solver-health');ownership=ROOT/'experiments/native-basalt-ndk-build/supervision-v2/ownership.py'
outerOut=Path('/workspace/scratch/native-basalt-jni-external/frontend-v2-ndk-reuse-v1');buildOut=outerOut/'build'
core=[v for v in idx['actual_objects']if v['role']=='potential19-core-reuse'];glue=[v for v in idx['actual_objects']if v['role']!='potential19-core-reuse']
if len(core)!=19 or len(glue)!=3:raise ValueError('exact19core-and3fresh-glue')
for row in core:
 if row['actual_ABI1_or_JNI_header_dependencies']or not row['matches_preflight']:raise ValueError('reused-core-must-not-depend-on-ABI1-headers')
 old=evidence['preflight_per_TU'][row['source']]
 if old['command']!=row['exact_actual_command']:raise ValueError('recorded-ordered-compiler-argv-drift')
 if old['inputs']!={p:evidence['actual_preflight_header_union'][p]for p in old['paths']}:raise ValueError('exact-per-TU-header-mapping')
oldDir=Path(evidence['compile_commands'][0]['directory']);ninja=oldDir/'build.ninja';rules=oldDir/'CMakeFiles/rules.ninja'
body=ninja.read_text();ruletext=rules.read_text()
blocks=re.findall(r'^build libwalkthu_basalt_jni\.so:.*?(?=\n\n)',body,re.M|re.S)
if len(blocks)!=1:raise ValueError('exact-actual-link-build-block')
values={k:v.strip()for k,v in re.findall(r'^  (\w+) = (.*)$',blocks[0],re.M)}
edge=shlex.split(blocks[0].splitlines()[0]);edgeObjects=edge[3:edge.index('|')]
orderedOriginal=[str((oldDir/v).resolve())for v in edgeObjects]
if orderedOriginal!=[row['actual_object']['realpath']for row in idx['actual_objects']]:raise ValueError('actual-Ninja-edge-and-index-object-order-must-match')
linkrules=re.findall(r'^rule CXX_SHARED_LIBRARY_LINKER__walkthu_basalt_jni_Release\n.*?(?=\n\n)',ruletext,re.M|re.S)
if len(linkrules)!=1:raise ValueError('exact-actual-link-rule')
line=re.search(r'^  command = (.*)$',linkrules[0],re.M).group(1)
if not line.startswith('$PRE_LINK && ')or not line.endswith(' && $POST_BUILD'):raise ValueError('owned-link-rule-wrapper')
line=line[len('$PRE_LINK && '):-len(' && $POST_BUILD')]
new=[];replacement={};steps=[]
for row in glue:
 old=row['source'];name='jni'if old.endswith('/jni.cpp')else Path(old).stem
 source=str(V2/'jni_v2.cpp')if name=='jni'else'@OUT@/prepared/'+name+'.cpp'
 args=list(row['exact_actual_command']);i=args.index('-o');args[i+1]='@OUT@/'+name+'.o'
 if args[-2:]!=['-c',old]:raise ValueError('exact-source-tail')
 args[-1]=source;args[1:1]=['-I@OUT@/prepared/include','-I@OUT@/prepared','-I@OUT@/jni']
 pre=[v for j,v in enumerate(args)if j not in [args.index('-o'),args.index('-o')+1]and v!='-c']
 steps.append({'name':name+'-preflight','argv':pre+['-M','-MT','@OUT@/'+name+'.o','-MF','@OUT@/'+name+'.pre.d'],'cap_s':60})
 steps.append({'name':name+'-compile','argv':args+['-MD','-MF','@OUT@/'+name+'.o.d'],'cap_s':180})
 new.append({'old_source':old,'source':source,'old_exact_command':row['exact_actual_command'],'new_exact_command':args,'intentional_changes':['prepend-only3-v2-include-roots','fresh-v2-source','fresh-owned-object-and-depfile-output'],'full_math_recompiled':False})
 replacement[row['actual_object_path']]='@OUT@/'+name+'.o'
objects=[replacement.get(row['actual_object_path'],row['actual_object_path'])for row in idx['actual_objects']]
values.update({'ARCH_FLAGS':'','LINK_PATH':'','in':' '.join(objects),'SONAME':'libwalkthu_basalt_batch_v2.so','TARGET_FILE':'@OUT@/libwalkthu_basalt_batch_v2.so'})
values['LINK_FLAGS']=values['LINK_FLAGS'].replace(str(V2.parent/'include/exports.map'),str(V2/'exports.map')).replace(str(evidencePath.parent/'ndk-link.map'),'@OUT@/link.map').replace('CMakeFiles/walkthu_basalt_jni.dir/link.d','@OUT@/link.d')
for key in sorted(values,key=len,reverse=True):line=line.replace('$'+key,values[key])
if '$'in line:raise ValueError('unexpanded-original-link-variable')
link=shlex.split(line);steps.append({'name':'v2-link','argv':link,'cap_s':60});steps.append({'name':'static-inspection','argv':[contract['python'],'-B',str(H/'inspect.py'),'--platform','android','@OUT@/libwalkthu_basalt_batch_v2.so'],'cap_s':30})
java=next(v['argv']for v in contract['commands']if v['name']=='java-declarations');java=[v.replace('@OUT@','@OUT@/jni')if v=='@OUT@'else v for v in java]
steps=[{'name':'finalization-fault-controls','argv':[contract['python'],'-B','-m','unittest','test_finalization.py'],'cap_s':20},{'name':'prepare-v2','argv':[contract['python'],'-B',str(V2/'prepare.py'),'--output','@OUT@/prepared'],'cap_s':30},{'name':'javac-v2','argv':java,'cap_s':30}]+steps
local={str(p):pin(p)for p in H.iterdir()if p.is_file()and p.name not in ['plan.json','wrapper-plan.json']}
metadata={str(p):pin(p)for p in [INDEX,evidencePath,RECEIPT,ninja,rules,contractPath,sourcePath,*proofs.values(),ownership,helper/'supervise.py',helper/'process_limits.py',imports/'run_trace.py',imports/'continuity/resource_watch.py']}
metadata[str(ROOT/'experiments/native-basalt-ndk-build/supervision-v2/results/actual-controls/receipt.json')]=pin(ROOT/'experiments/native-basalt-ndk-build/supervision-v2/results/actual-controls/receipt.json')
plan={'schema':'walkthu-native-frontend-v2-NDK-selective-build-plan/v1','released':False,'status':'UNRELEASED-source-only-not-executable-admission','python':contract['python'],'source_plan':{'path':str(sourcePath),**pin(sourcePath)},'contract_plan':{'path':str(contractPath),**pin(contractPath)},'actual_NDK_index':{'path':str(INDEX),**pin(INDEX)},'actual_build_evidence':{'path':str(evidencePath),**pin(evidencePath)},'actual_build_receipt':{'path':str(RECEIPT),**pin(RECEIPT)},'source_tool_candidate_pins_ref':{'path':str(contractPath),'sha256':sha(contractPath.read_bytes()),'json_key':'source_and_tools'},'metadata_pins':metadata,'new_local_pins':local,'reused_core':core,'fresh_glue':new,'exact_old_per_TU_inputs':{r['source']:{'path':str(evidencePath),'evidence_sha256':EVIDENCE_SHA,'json_keys':['preflight_per_TU',r['source'],'inputs'],'path_count':len(evidence['preflight_per_TU'][r['source']]['inputs']),'canonical_mapping_sha256':sha(json.dumps(evidence['preflight_per_TU'][r['source']]['inputs'],sort_keys=True,separators=(',',':')).encode())}for r in core},'old_actual_link_inputs':evidence['actual_link_inputs'],'commands':steps,'expected_JNI_header':'org_walkthu_nativebasalt_NativeBatchV2.h','expected_object_count':22,'reused_NDK_objects':19,'new_glue_objects':3,'math_objects_compiled':0,'GNU_or_WASM_objects_reused':False,'prerequisite_combined_proof':combined,'original_contract_whole_result':'FAILED;209.960s/tool137/zombie not rewritten','combined_contract_nominal_cost_s':230.260,'ownership_helper':{'path':str(ownership),**pin(ownership)},'owned_build_output':str(buildOut),'actual_original_link_object_order':orderedOriginal,'whole_cap_s':900,'work_cap_s':840,'CPU':0,'forecast_additional_bytes':4*1024**3,'forecast_is_not_quota':True,'child_virtual_limit_bytes':6*1024**3,'sampled_shared_guard_bytes':15*1024**3,'sample_interval_s':0.5,'per_compiler_RSS_bound_coverage':'UNKNOWN; originalABI1 sampler defect not repaired; transitive PID/start and shared resource observations are sampled, not own-RSS quota','output_cap_bytes':64*1024**2,'individual_file_cap_bytes':16*1024**2,'overlay_reserve_bytes':512*1024**2,'worker_local_overlay_reserve_bytes':128*1024**2,'root_output_filesystem_reserve_bytes':512*1024**2,'tmp_reserve_bytes':512*1024**2,'compiler_execution':False,'estimator_executed':False,'Android_executed':False,'native_qualified':False,'required_guards':['exact-source-tool-object-depfile-per-TU-header bodies/aliases before and after','old core ordered compiler arguments/macros/includes immutable; no new generated-target macro drift','3 fresh -M closure before compile and exact actual .d afterwards','22 actual objects plus exact allowed runtime/CRT/archive link trace','distinct v2 SONAME/11exports/replyTLS/16KiB/no-textrel inspection','actual55 inner logs+separate completed metadata+new tool0 and original failed137/zombie prerequisite','bounded owned subreaper cleanup/groups/adopted absence and post-publication deadline/OOM/space checks','actual static artifact is not Android execution or app mount']}
(H/'plan.json').write_text(json.dumps(plan,indent=2)+'\n')
stageSHA=pin(H/'plan.json')['sha256'];paths=[Path(contract['python']),H/'launch.py',H/'plan.py',H/'build.py',H/'test_finalization.py',H/'inspect.py',H/'plan.json',helper/'supervise.py',helper/'process_limits.py',imports/'run_trace.py',imports/'continuity/resource_watch.py',ownership,*proofs.values()]
wrapper={'schema':'walkthu-v2-selective-NDK-root-wrapper-plan/v1','released':False,'command':[contract['python'],'-B',str(H/'build.py'),'--plan',str(H/'plan.json'),'--plan-sha256',stageSHA,'--output',str(buildOut)],'cwd':str(H),'inputs':[{'path':str(path),'bytes':pin(path)['bytes'],'sha256':pin(path)['sha256']}for path in paths],'whole_s':900,'execution_s':840,'file_cap_bytes':16*1024**2,'output_cap_bytes':64*1024**2,'effective_overlay_reserve_bytes':512*1024**2,'tmp_reserve_bytes':512*1024**2,'additional_reservation_bytes':4352*1024**2,'own4096MiB_forecast_not_RSS_quota':True,'root256MiB_allowance':True,'output':str(outerOut),'stage_plan_sha256':stageSHA,'source_only':True,'owned_CPU':0,'preimport_verified_launcher_required':True,'helper_absence_paths':[str(imports/'process_limits.py'),str(imports/'continuity/process_limits.py'),str(imports/'resource_watch.py')]}
(H/'wrapper-plan.json').write_text(json.dumps(wrapper,indent=2)+'\n')
print(json.dumps({'plan_sha256':stageSHA,'wrapper_plan_sha256':pin(H/'wrapper-plan.json')['sha256'],'reused19_NDK_metadata_bound':True,'new3_commands':True,'source_only':True,'tool_object_header_body_hashes_refreshed':False,'execution_supervisor_ready':True,'actual_combined_contract_prerequisite_bound':True}))
