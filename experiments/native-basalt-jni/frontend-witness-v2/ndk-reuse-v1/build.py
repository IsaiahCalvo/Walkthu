"""MIT. Actual selective NDK worker; execute only under the exact admitted outer supervisor."""
import argparse,hashlib,json,os,resource,shlex,subprocess,time,types
from pathlib import Path
H=Path(__file__).resolve().parent
sha=lambda b:hashlib.sha256(b).hexdigest()
_tick=lambda:None
def pin(path):
 p=Path(path);d=hashlib.sha256()
 with p.open('rb')as f:
  for b in iter(lambda:f.read(1024**2),b''):_tick();d.update(b)
 return {'bytes':p.stat().st_size,'sha256':d.hexdigest(),'realpath':str(p.resolve())}
def read(path,digest):
 b=Path(path).read_bytes()
 if sha(b)!=digest:raise ValueError('exact-JSON-bytes')
 return json.loads(b)
def deps(path,cwd):
 b=Path(path).read_text().replace('\\\n',' ')
 if ':'not in b:raise ValueError('actual-depfile-shape')
 return sorted({str((Path(v)if Path(v).is_absolute()else Path(cwd)/v).resolve())for v in shlex.split(b.split(':',1)[1])})

PASSED='passed-selective-NDK-v2-build-and-static-ELF-only'
def finalize_build(result,guard,sample,save,receipt_pin,elapsed,emit=print):
 try:
  guard();result['all_source_output_post_guard']=True;sample(True)
 except BaseException as e:result.update(status='failed',all_source_output_post_guard=False,post_error={'type':type(e).__name__,'reason':str(e)[:400]})
 try:save()
 except BaseException as e:result.update(status='failed',publication_error=type(e).__name__);return 1
 try:
  sample(True);terminal={'status':result['status'],'evidence_sha256':receipt_pin(),'post_publication_s_lower_bound':elapsed(),'actual_exit0_required':True,'Android_executed':False,'native_qualified':False}
  emit(json.dumps(terminal));sample(True)
 except BaseException as e:
  result.update(status='failed',post_publication_error={'type':type(e).__name__,'reason':str(e)[:400]})
  try:save()
  except BaseException:pass
  return 1
 return 0 if result['status']==PASSED else 1
def main():
 global _tick
 p=argparse.ArgumentParser();p.add_argument('--plan',type=Path,required=True);p.add_argument('--plan-sha256',required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args();plan=read(a.plan,a.plan_sha256);out=a.output
 if str(out)!=plan['owned_build_output']or out.exists()or any(p.is_symlink()for p in out.parents):raise ValueError('fresh-owned-planned-build-output')
 out.mkdir(mode=0o700,exist_ok=False);(out/'jni').mkdir();(out/'tmp').mkdir();os.environ['TMPDIR']=str(out/'tmp');resource.setrlimit(resource.RLIMIT_CORE,(0,0));resource.setrlimit(resource.RLIMIT_AS,(6*1024**3,6*1024**3))
 evidence=read(plan['actual_build_evidence']['path'],plan['actual_build_evidence']['sha256']);contract=read(plan['contract_plan']['path'],plan['contract_plan']['sha256']);known={str(Path(k).resolve()):v for k,v in contract['source_and_tools'].items()};known.update(evidence['actual_preflight_header_union'])
 r={'schema':'walkthu-native-v2-selective-NDK-build-evidence/v1','status':'pending','commands':[],'reused_NDK_objects':19,'fresh_glue_objects':3,'math_objects_compiled':0,'GNU_or_WASM_object_reuse':False,'Android_executed':False,'estimator_executed':False,'native_qualified':False,'per_compiler_RSS_coverage':'UNKNOWN; transitive PID/start ledger and shared resource observations are sampled, not an own-RSS quota','actual_worker_PID':os.getpid(),'actual_root_wrapper_PID':os.getppid(),'actual_affinity':sorted(os.sched_getaffinity(0)),'ownership_samples':[]};started=time.monotonic()
 baseline=None;last=None;observer=None
 def tick(force=False):
  nonlocal baseline,last
  now=time.monotonic()
  if now-started>=820:raise TimeoutError('worker-work820-within-outer840')
  if not force and last is not None and now-last<.5:return
  cg=Path('/sys/fs/cgroup');stats=dict((k,int(v))for k,v in map(str.split,(cg/'memory.stat').read_text().splitlines()));events=dict((k,int(v))for k,v in map(str.split,(cg/'memory.events').read_text().splitlines()));m={'at_s':now-started,'conservative_bytes':sum(stats.get(k,0)for k in ['anon','shmem','kernel','file_dirty','file_writeback']),'oom':events['oom'],'oom_kill':events['oom_kill'],'sample_gap_s':None if last is None else now-last};last=now
  if baseline is None:baseline=m
  if m['conservative_bytes']>=15*1024**3 or any(m[k]>baseline[k]for k in ['oom','oom_kill']):raise RuntimeError('sampled-shared-memory-or-OOM')
  for root,reserve in [('/workspace',128*1024**2),('/tmp',512*1024**2)]:
   fs=os.statvfs(root)
   if fs.f_bavail*fs.f_frsize<reserve:raise RuntimeError('filesystem-reserve')
  owned=observer.snapshot()if observer else[];r['ownership_samples'].append({'resource':m,'owned_PID_start_rows':owned})
 def save():r['elapsed_s_lower_bound']=time.monotonic()-started;(out/'build-evidence.json').write_text(json.dumps(r,indent=2)+'\n')
 def verify(path,wanted):
  if pin(path)!=wanted:raise ValueError('actual-input-body-or-alias-drift:'+str(path))
 def core_guard():
  for row in plan['reused_core']:
   verify(row['actual_object_path'],row['actual_object']);verify(row['actual_depfile']['realpath'],row['actual_depfile']);s=row['source'];pre=evidence['preflight_per_TU'][s];ref=plan['exact_old_per_TU_inputs'][s];mapping=pre['inputs']
   if sha(json.dumps(mapping,sort_keys=True,separators=(',',':')).encode())!=ref['canonical_mapping_sha256']or len(mapping)!=ref['path_count']or pre['command']!=row['exact_actual_command']:raise ValueError('exact-original-per-TU-compile-context')
   if deps(row['actual_depfile']['realpath'],Path(evidence['compile_commands'][0]['directory']))!=sorted(mapping):raise ValueError('actual-original-depfile-mapping')
   if row['actual_ABI1_or_JNI_header_dependencies']:raise ValueError('core-ABI1-dependency-not-reusable')
   for path,value in mapping.items():verify(path,value)
  for path,value in evidence['actual_link_inputs'].items():
   # The original three glue objects are not reused, but their old authority
   # remains immutable; later actual trace must exclude them.
   verify(path,value)
 def generated():
  names={'backend.cpp','frontend.cpp','jni_v2.cpp','witness.hpp','inputs.cmake','residual_integration.h','derivation.json','batch.h','batch_v2.h','contract.hpp','model_store.hpp','sha256.hpp','reply_buffer.hpp','native_context_adapter.h','exports.map'};result={}
  for path in (out/'prepared').rglob('*'):
   if path.is_symlink():raise ValueError('generated-source-symlink')
   if path.is_file():
    if path.name not in names:raise ValueError('unlisted-generated-source')
    result[str(path.resolve())]=pin(path)
  header=out/'jni/org_walkthu_nativebasalt_NativeBatchV2.h';text=header.read_text();symbols=set(__import__('re').findall(r'Java_org_walkthu_nativebasalt_NativeBatchV2_\w+',text))
  expected={'Java_org_walkthu_nativebasalt_NativeBatchV2_'+s for s in ['create','creation','submit','pump','close']}
  if symbols!=expected:raise ValueError('actual-five-v2-javac-signatures')
  result[str(header.resolve())]=pin(header);return result
 def closure(paths):
  result={}
  for path in paths:
   wanted=owned.get(path,known.get(path))
   if wanted is None:raise ValueError('unadmitted-new-NDK-header:'+path)
   verify(path,wanted);result[path]=wanted
  return result
 owned={};preflight={};compiled={};save()
 def full_guard():
  if pin(a.plan)['sha256']!=a.plan_sha256:raise ValueError('immutable-v2-build-plan')
  pins=dict(contract['source_and_tools']);pins.update(evidence['actual_preflight_header_union']);pins.update(plan['metadata_pins']);pins.update(plan['new_local_pins'])
  for path,wanted in pins.items():verify(path,wanted)
  core_guard()
 try:
  if r['actual_affinity']!=[0]:raise ValueError('exact-CPU0')
  proof={k:read(v['path'],v['sha256'])for k,v in plan['prerequisite_combined_proof'].items()}
  old=proof['original_pending_receipt'];meta=proof['completion_stage'];outer=proof['completion_outer'];observed=proof['completion_tool']
  if old['status']!='pending'or len(old['phases'])!=12 or any(row.get('exit_code')!=0 for row in old['phases'])or proof['original_failed_tool']['actual_tool_exit']!=137:raise ValueError('original-inner12-and-failed137-must-be-preserved')
  if not meta['status'].startswith('passed-saved-inner55-')or meta['source_and_output_pre_guard']is not True or meta['source_and_output_post_guard']is not True or meta['actual_control_counts']!={'CPP_pass':25,'TS':{'tests':30,'pass':30,'fail':0,'skipped':0}}:raise ValueError('exact-completed55-metadata')
  if outer['status']!='passed'or outer['exit_code']!=0 or not outer['source_unchanged']or outer['remaining_owned']or outer['remaining_groups']or observed['actual_tool_exit']!=0 or observed['original180_result']!='FAILED':raise ValueError('separate-completion-actual-exit-and-cleanup')
  r['prerequisite_combined_proof']=plan['prerequisite_combined_proof']
  op=plan['ownership_helper'];raw=Path(op['path']).read_bytes()
  if sha(raw)!=op['sha256']:raise ValueError('authenticated-transitive-ownership-helper')
  module=types.ModuleType('exact_ndk_transitive_ownership');exec(compile(raw,op['path'],'exec'),module.__dict__);observer=module.ProcOwnership();_tick=tick;tick(True);full_guard();r['old19_pre_guard']=True
  for job in plan['commands']:
   args=[v.replace('@OUT@',str(out))for v in job['argv']];row={'name':job['name'],'argv':args,'status':'started'};r['commands'].append(row);save();at=time.monotonic()
   try:
    with(out/(job['name']+'.log')).open('xb')as log:result=subprocess.run(args,cwd=H,stdout=log,stderr=subprocess.STDOUT,timeout=job['cap_s'],check=False)
    row['exit_code']=result.returncode
    if result.returncode:raise ValueError('actual-command-nonzero:'+job['name'])
    row['status']='passed'
   except BaseException as e:row['status']='failed';row['error']=type(e).__name__;raise
   finally:row['wall_s']=time.monotonic()-at;save()
   if job['name']=='finalization-fault-controls':
    text=(out/(job['name']+'.log')).read_text()
    if 'Ran 5 tests'not in text or not text.rstrip().endswith('OK'):raise ValueError('exact-five-finalization-fault-controls')
    r['finalization_fault_controls']=5
   if job['name']=='javac-v2':owned=generated();r['generated_source_and_header_pins']=owned
   if job['name'].endswith('-preflight'):
    name=job['name'][:-len('-preflight')];preflight[name]=closure(deps(out/(name+'.pre.d'),H))
   if job['name'].endswith('-compile'):
    name=job['name'][:-len('-compile')];paths=deps(out/(name+'.o.d'),H)
    if paths!=sorted(preflight[name]):raise ValueError('actual-new-differs-from-preflight')
    closure(paths);compiled[name]={'object':pin(out/(name+'.o')),'depfile':pin(out/(name+'.o.d')),'headers':preflight[name]}
  if len(compiled)!=3:raise ValueError('exact-three-new-objects')
  reused={str(Path(row['actual_object_path']).resolve()):row['actual_object']for row in plan['reused_core']};new={str((out/(name+'.o')).resolve()):v['object']for name,v in compiled.items()};expected_objects={**reused,**new};old_glue={str(Path(v['actual_object_path']).resolve())for v in read(plan['actual_NDK_index']['path'],plan['actual_NDK_index']['sha256'])['actual_objects']if v['role']!='potential19-core-reuse'}
  trace={}
  for line in(out/'v2-link.log').read_text().splitlines():
   value=line.strip()
   if not value or any(c.isspace()for c in value):continue
   path=Path(value.split('(',1)[0]);path=path if path.is_absolute()else H/path
   if not path.is_file():continue
   key=str(path.resolve());wanted=expected_objects.get(key,evidence['actual_link_inputs'].get(key))
   if key in old_glue or wanted is None:raise ValueError('unadmitted-or-old-glue-link-input:'+key)
   verify(path,wanted);trace[key]=wanted
  if not set(expected_objects)<=set(trace):raise ValueError('exact-all22-actual-link-objects')
  runtime=evidence['separately_required_packaged_shared_runtime'];verify(runtime['realpath'],{k:runtime[k]for k in ['bytes','sha256','realpath']})
  if runtime['realpath']not in trace:raise ValueError('actual-shared-runtime-trace-required')
  inspected=json.loads((out/'static-inspection.log').read_text());elf=pin(out/'libwalkthu_basalt_batch_v2.so')
  if inspected['artifact_sha256']!=elf['sha256']or inspected['loaded']is not False:raise ValueError('actual-static-ELF-inspection')
  full_guard();r.update(old19_post_guard=True,status='passed-selective-NDK-v2-build-and-static-ELF-only',actual_new_compiler_depfiles=compiled,actual_link_inputs=trace,ELF=elf,inspection=inspected,required_packaged_runtime=runtime)
 except BaseException as e:r.update(status='failed',error={'type':type(e).__name__,'reason':str(e)[:500]});raise
 finally:final_exit=finalize_build(r,full_guard,tick,save,lambda:pin(out/'build-evidence.json')['sha256'],lambda:time.monotonic()-started,lambda value:print(value,flush=True))
 return final_exit
if __name__=='__main__':raise SystemExit(main())
