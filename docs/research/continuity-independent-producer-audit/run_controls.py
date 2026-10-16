"""MIT. Independent static source checks and tiny actual-header controls; no estimator/SDK/WASM."""
import time
START=time.monotonic()
import ast,hashlib,json,os,re,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent
PRODUCER=Path('/workspace/scratch/indoor-basalt-original-native-profile/experiments/basalt-solver-health/continuity')
PREPARED=Path('/tmp/walkthu-basalt-solver-health-external/continuity-prepared-final-v1')
OBSERVED=Path('/workspace/scratch/basalt-geometric-residual-observer-external/backend-v1/port/sqrt_keypoint_vio.cpp')
WRAPPER=Path('/workspace/scratch/basalt-geometric-residual-observer-external/mono-quality-backend-v1/port/reactor.cpp')
OLD_HEADER=Path('/workspace/scratch/basalt-vio-incremental-external/port/include/basalt/vi_estimator/sqrt_keypoint_vio.h')
HELPER=Path('/workspace/scratch/indoor-basalt-geometric-residual-observer/experiments/basalt-geometric-residual-observer/negative-replay/owned_runner.py')
sys.path.insert(0,str(HELPER.parent))
from owned_runner import Runner
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def need(v,r):
 if not v:raise ValueError(r)
def strip(text):
 begin='\n// BEGIN WALKTHU CONTINUITY ADDITION\n';end='// END WALKTHU CONTINUITY ADDITION\n';count=0
 while begin in text:
  a=text.index(begin);b=text.index(end,a)+len(end);text=text[:a]+text[b:];count+=1
 need(end not in text,'unpaired-addition-end');return text,count

def main():
 out=Path(sys.argv[1]);out.mkdir(exist_ok=False);os.sched_setaffinity(0,{2})
 r={'schema':'walkthu-independent-continuity-source-controls-v1','status':'pending','commands':[],'whole_cap_s':90,'cpu_affinity':[2],'shared_host_contention':True,'performance_qualification':False,'estimator_SDK_or_WASM_execution':False,'data_or_GT_read':False,'native_qualified_positions':0}
 runner=Runner(out,START,90,r)
 paths=[HERE/'header_scope_controls.cc',HERE/'run_controls.py',HELPER,OBSERVED,WRAPPER,OLD_HEADER,*[PRODUCER/p for p in ['core.h','snapshot.h','continuity_collector.h','prepare.py','protocol.md']],PREPARED/'sqrt_keypoint_vio.cpp',PREPARED/'reactor.cpp',PREPARED/'include/basalt/vi_estimator/sqrt_keypoint_vio.h',Path('/workspace/scratch/basalt-runtime-external/source/include/basalt/utils/imu_types.h'),Path('/workspace/scratch/basalt-runtime-external/source/include/basalt/vi_estimator/landmark_database.h')]
 pins={str(p):sha(p)for p in paths};r['source_pins']=pins;runner.save()
 try:
  need(not any(os.environ.get(k)for k in ['CPATH','CPLUS_INCLUDE_PATH','C_INCLUDE_PATH','LIBRARY_PATH','LD_PRELOAD']),'ambient-source-injection')
  text,blocks=strip((PREPARED/'sqrt_keypoint_vio.cpp').read_text());need(text==OBSERVED.read_text()and blocks==8,'exact-observed-source-strip')
  wrapper,wrapperBlocks=strip((PREPARED/'reactor.cpp').read_text());need(wrapperBlocks==5,'exact-wrapper-additions')
  replacements=[('    return reply("created", 0, Json{{"handle", current->handle}, {"continuity_registration",continuity_registration}});','    return reply("created", 0, Json{{"handle", current->handle}});'),('    current.reset(); return reply("destroyed", 0, Json{{"continuity_retirement",continuity_retirement}});','    current.reset(); return reply("destroyed", 0);')]
  for before,after in replacements:need(wrapper.count(before)==1,'one-sidecar-return');wrapper=wrapper.replace(before,after)
  need(wrapper==WRAPPER.read_text(),'exact-original-wrapper-strip')
  header=(PREPARED/'include/basalt/vi_estimator/sqrt_keypoint_vio.h').read_text();addition='    uint64_t continuity_generation = 0; // Source-owned lifetime, never caller input.\n'
  need(header.count(addition)==1 and header.replace(addition,'')==OLD_HEADER.read_text(),'nested-worker-only-header-addition')
  code=(PRODUCER/'prepare.py').read_text();ast.parse(code);need(code.count("after('        backup();'")==1 and code.count("after('          restore();'")==1,'backup-restore-source-hooks')
  r['static_source_checks']={'whole_observed_source_restored':True,'observed_addition_blocks':blocks,'whole_original_wrapper_restored':True,'wrapper_addition_blocks':wrapperBlocks,'nested_worker_only_header_addition':True,'producer_module_built_by_this_check':False};runner.save()
  runner.run(['/usr/bin/g++','-std=c++17','-O0','-g0','-UNDEBUG','-Wall','-Wextra','-pedantic',HERE/'header_scope_controls.cc','-o',out/'header-scope-controls'],'compile-header-only',25)
  runner.run([out/'header-scope-controls'],'run-header-only',20)
  controls=json.loads((out/'run-header-only.log').read_text());need(controls['authored_actual_header_assertions']>=25 and controls['private_cache_and_history_omissions_demonstrated']is True and controls['world_event_time_not_recorded_demonstrated']is True and controls['estimator_or_WASM_executed']is False,'expected-actual-header-scope-controls')
  r['controls']=controls
  for p,d in pins.items():need(sha(p)==d,'selected-source-drift')
  r.update(status='passed-header-and-static-source-controls-only',selected_source_unchanged=True)
 except BaseException as error:r.update(status='failed',error_type=type(error).__name__,error=str(error))
 finally:
  r['no_child_running']=all(x.get('cleanup_complete')is True for x in r['commands']);r['within_budget']=time.monotonic()-START<=90
  if not r['no_child_running']or not r['within_budget']:r['status']='failed'
  runner.save();print(json.dumps({'status':r['status'],'post_receipt_wall_s_lower_bound':time.monotonic()-START,'no_child_running':r['no_child_running'],'final_exit_tail':'unmeasured'}))
 return 0 if r['status']=='passed-header-and-static-source-controls-only'and time.monotonic()-START<=90 else 1
if __name__=='__main__':raise SystemExit(main())
