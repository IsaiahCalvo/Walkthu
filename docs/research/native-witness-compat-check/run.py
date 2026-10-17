#!/usr/bin/env python3
"""Focused actual capture-port tests, unchanged production lint rules and full mobile typecheck; no runtime native/Android execution."""
import time
START=time.monotonic()
import argparse,ctypes,hashlib,json,os,pathlib,resource,signal,subprocess,uuid
HERE=pathlib.Path(__file__).resolve().parent
from verification import verify_inputs
LIMIT=15*1024**3

def digest(p):return hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
def write(p,j):p.write_text(json.dumps(j,indent=2,sort_keys=True)+'\n')
def stats():
 root=pathlib.Path('/sys/fs/cgroup'); s={k:int(v)for k,v in (line.split()for line in (root/'memory.stat').read_text().splitlines())}
 events={k:int(v)for k,v in (line.split()for line in (root/'memory.events').read_text().splitlines())}
 return {'conservative_bytes':sum(s[k]for k in ['anon','shmem','kernel']),'oom':events.get('oom',0),'oom_kill':events.get('oom_kill',0),'oom_group_kill':events.get('oom_group_kill',0),'tmp_free':__import__('shutil').disk_usage('/tmp').free,'overlay_free':__import__('shutil').disk_usage('/workspace').free}
def processes():
 result={}
 for d in pathlib.Path('/proc').iterdir():
  if not d.name.isdigit():continue
  try:
   raw=(d/'stat').read_text();parts=raw[raw.rfind(')')+2:].split()
   result[int(d.name)]={'state':parts[0],'ppid':int(parts[1]),'group':int(parts[2]),'start':parts[19],'rss':int(parts[21])*os.sysconf('SC_PAGE_SIZE')}
  except FileNotFoundError:continue
 return result

def publish_checked(out,receipt,observe,save=write,emit=None):
 """Exit 0 requires checks AFTER receipt, post-write artifact and terminal stdout.
 File/stdout timestamps are honest lower bounds; external actual exit/duration is mandatory.
 """
 if emit is None:emit=lambda value:print(json.dumps(value),flush=True)
 try:
  before=observe();receipt['final_before_publication']=before;receipt['wall_s_lower_bound']=before['wall_s']
  receipt['observation_scope']='lower-bound before publication; success additionally requires post-stdout checks and actual exit 0'
  receipt['actual_exit0_and_external_duration_required']=True
  save(out/'receipt.json',receipt)
  post=observe()
  save(out/'post-write-observation.json',{'status':receipt['status'],'observation':post,'receipt_write_completed':True,'actual_exit0_still_required':True})
  terminal=observe()
  emit({'status':receipt['status'],'receipt':str(out/'receipt.json'),'wall_s_lower_bound':terminal['wall_s'],
    'remaining_owned':terminal['remaining_owned'],'actual_exit0_required':True})
  observe() # Includes final stdout and every prior publication operation in the exit decision.
  return 0 if receipt['status']=='passed'else 1
 except BaseException as e:
  receipt['status']='failed';receipt['publication_or_terminal_error']=str(e)[:300]
  try:save(out/'receipt.json',receipt)
  except BaseException:pass
  try:emit({'status':'failed','receipt':str(out/'receipt.json'),'terminal_failure':str(e)[:300],'actual_exit_code':1})
  except BaseException:pass
  return 1

def main():
 started=START;a=argparse.ArgumentParser();a.add_argument('--plan',required=True);a.add_argument('--expected-plan-sha256',required=True);a.add_argument('--minor-reserve-bytes',required=True,type=int);a.add_argument('--admission',required=True);a.add_argument('--admission-sha256',required=True);args=a.parse_args()
 plan_bytes=pathlib.Path(args.plan).read_bytes();plan_sha=hashlib.sha256(plan_bytes).hexdigest()
 if plan_sha!=args.expected_plan_sha256:raise RuntimeError('source-plan-hash-mismatch')
 plan=json.loads(plan_bytes)
 admission_bytes=pathlib.Path(args.admission).read_bytes();assert hashlib.sha256(admission_bytes).hexdigest()==args.admission_sha256
 admission=json.loads(admission_bytes);assert admission['released']is True and admission['plan_sha256']==plan_sha and admission['source_commit']==plan['source_commit']
 assert type(admission['other_future_growth_bytes'])is int and admission['other_future_growth_bytes']>=0 and admission['other_future_growth_bytes']==args.minor_reserve_bytes
 assert plan['schema']=='walkthu-native-witness-compat-focused-plan/v1' and plan['source_frozen']is True
 out=pathlib.Path('/workspace/scratch/native-witness-compat-check-external')/str(uuid.uuid4());out.mkdir(parents=True)
 (out/'tmp').mkdir();(out/'node-compile-cache').mkdir()
 sample_stream=(out/'resources.jsonl').open('x');sample_count=0
 receipt={'schema':plan.get('receipt_schema','native-basalt-android-host-api-check/v1'),'status':'failed','id':out.name,'phases':[],'remaining_owned':None,'group_absence':None,'runtime_executed':False,'source_plan_sha256':plan_sha}
 pins=plan['inputs']; groups=[]; tracked={}; current=None; initial=None; own_peak=0; shared_peak=0; active_rss=plan['owned_rss_bytes']
 def owned():
  allp=processes(); selected={pid:v for pid,v in allp.items()if (pid in tracked and v['start']==tracked[pid])or v['ppid']==os.getpid()or v['group']in groups}
  changed=True
  while changed:
   changed=False
   for pid,v in allp.items():
    if pid not in selected and v['ppid']in selected:selected[pid]=v;changed=True
  for pid,v in selected.items():tracked[pid]=v['start']
  return selected
 def reap():
  nonlocal current
  while True:
   try:
    pid,status,usage=os.wait4(-1,os.WNOHANG)
    if pid==0:break
    if current is not None and pid==current.pid:
     current.returncode=os.waitstatus_to_exitcode(status)
     phase.update(exit_code=current.returncode,wall_s=time.monotonic()-t,wait4_maxrss_kib=usage.ru_maxrss,observed_during_cleanup=True)
     current=None
   except ChildProcessError:break
 def guard(final=False):
  nonlocal own_peak,shared_peak,sample_count
  x=stats();o=owned();rss=sum(v['rss']for v in o.values())+processes()[os.getpid()]['rss'];own_peak=max(own_peak,rss);shared_peak=max(shared_peak,x['conservative_bytes'])
  if x['conservative_bytes']>=LIMIT or any(x[k]!=initial[k]for k in ('oom','oom_kill','oom_group_kill')):raise RuntimeError('shared-memory-or-oom-guard')
  if rss>active_rss or x['tmp_free']<512*1024**2 or x['overlay_free']<128*1024**2:raise RuntimeError('owned-memory-or-disk-guard')
  if sum(f.stat().st_size for f in out.rglob('*') if f.is_file())>plan['output_cap_bytes']:raise RuntimeError('output-cap')
  if time.monotonic()-started >= (plan['whole_cap_s'] if final else plan['work_cap_s']):raise RuntimeError('whole-cap' if final else 'work-cap')
  sample_count+=1
  if sample_count>5000:raise RuntimeError('resource-sample-capacity')
  if not sample_stream.closed:
   sample_stream.write(json.dumps({'elapsed_s':time.monotonic()-started,'sample':sample_count,'owned_rss_bytes':rss,'stage_owned_rss_cap_bytes':active_rss,**x})+'\n');sample_stream.flush()
  return x
 def verify(final=False):
  root=pathlib.Path(plan['source_root'])
  head=subprocess.check_output(['git','-c','core.preloadIndex=false','-c','index.threads=1','rev-parse','HEAD'],cwd=root,text=True,timeout=10).strip()
  dirty=subprocess.check_output(['git','-c','core.preloadIndex=false','-c','index.threads=1','status','--porcelain','--untracked-files=all','--',*plan['protected_trees']],cwd=root,text=True,timeout=10).strip()
  if head!=plan['source_commit']or dirty:raise RuntimeError('current-source-commit-or-clean-guard')
  def check_input(item):
   path,meta=item;p=pathlib.Path(path)
   if str(p.resolve())!=meta['realpath']or p.stat().st_size!=meta['bytes']or digest(p)!=meta['sha256']:raise RuntimeError('input-guard:'+p.name)
  def budget():
   if time.monotonic()-started >= (plan['whole_cap_s'] if final else plan['work_cap_s']):raise RuntimeError('whole-cap'if final else'work-cap')
  verify_inputs(pins.items(),check_input,budget,lambda:guard(final=final))
 def request_stop(signum,_frame):raise TimeoutError('outer-signal:'+str(signum))
 try:
  signal.signal(signal.SIGTERM,request_stop)
  assert ctypes.CDLL(None,use_errno=True).prctl(36,1,0,0,0)==0,'subreaper-unavailable'
  os.sched_setaffinity(0,{plan['cpu']});receipt['affinity']=sorted(os.sched_getaffinity(0))
  initial=stats();receipt['initial_resources']=initial
  assert all(initial[k]==0 for k in ('oom','oom_kill','oom_group_kill')),'historical-oom-not-zero'
  assert initial['conservative_bytes']+plan['physical_estimate_bytes']+args.minor_reserve_bytes<LIMIT,'admission-memory'
  assert initial['overlay_free']>=128*1024**2+plan['output_cap_bytes'],'forecast-workspace-output-plus128floor'
  verify();guard();receipt['source_pre_held']=True
  assert pathlib.Path(plan['source_root']).resolve()==pathlib.Path('/workspace/scratch/indoor-witness-compat-scope')
  receipt['command_failures']=[]
  for command in plan['commands']:
   active_rss=command.get('owned_rss_bytes',plan['owned_rss_bytes']);guard();argv=[v.replace('{OUT}',str(out)).replace('{WRAPPER}',str(HERE))for v in command['argv']];phase={'label':command['label'],'argv':argv,'status':'started'};receipt['phases'].append(phase)
   with (out/(command['label']+'.stdout')).open('wb')as stdout,(out/(command['label']+'.stderr')).open('wb')as stderr:
    env={k:v for k,v in os.environ.items()if k not in ('NODE_OPTIONS','NODE_PATH','PYTHONPATH','PYTHONHOME','LD_PRELOAD','LD_LIBRARY_PATH','JAVA_TOOL_OPTIONS','JDK_JAVA_OPTIONS','_JAVA_OPTIONS','KOTLIN_OPTS','JAVA_OPTS','CLASSPATH')}
    env.update(PYTHONDONTWRITEBYTECODE='1',EXPO_NO_DOTENV='1',TMPDIR=str(out/'tmp'),TMP=str(out/'tmp'),TEMP=str(out/'tmp'),NODE_COMPILE_CACHE=str(out/'node-compile-cache'))
    t=time.monotonic();current=subprocess.Popen(argv,cwd=command['cwd'],stdout=stdout,stderr=stderr,start_new_session=True,env=env);groups.append(current.pid);phase['group']=current.pid;timed_out=False
    def collect_current():
     nonlocal current
     pid,status,usage=os.wait4(current.pid,os.WNOHANG)
     if not pid:return False
     code=os.waitstatus_to_exitcode(status);current.returncode=code
     phase.update(exit_code=code,wall_s=time.monotonic()-t,wait4_maxrss_kib=usage.ru_maxrss,user_s=usage.ru_utime,system_s=usage.ru_stime)
     current=None;return True
    while True:
     if collect_current():
      timed_out=phase['wall_s']>=command['cap_s']
      break
     guard()
     if time.monotonic()-t>=command['cap_s']:
      timed_out=True
      # One serial job is active. Retained start-tick ownership covers its
      # detached/adopted descendants; no unrelated process is signalled.
      for sig,duration in [(signal.SIGTERM,1),(signal.SIGKILL,2)]:
       for pid,v in owned().items():
        if v['state']!='Z':
         try:os.kill(pid,sig)
         except ProcessLookupError:pass
       end=time.monotonic()+duration
       while time.monotonic()<end:
        if current is not None:collect_current()
        if current is None:reap()
        if current is None and not owned():break
        guard();time.sleep(.05)
       if current is None and not owned():break
      if current is not None:raise RuntimeError('failed-child-exit-unobserved:'+command['label'])
      break
     time.sleep(.5)
   reap();after=processes();absent=not any(v['group']==phase['group']for v in after.values())
   phase['group_absent_after_exit']=absent
   if owned()or not absent:raise RuntimeError('phase-lifecycle-not-absent:'+command['label'])
   if timed_out:phase['child_cap_exceeded']=True
   if not timed_out and phase['exit_code']==0:
    try:
     if 'expected_tests'in command:
      result=json.loads((out/command['report']).read_bytes());assert result['numPassedTests']==command['expected_tests']and result['numFailedTests']==0 and result.get('numPendingTests',0)==0 and len(result['testResults'])==2,'exact-selected-case-count'
     if 'minimum_expected_tests'in command:
      result=json.loads((out/command['report']).read_bytes());assert result['numPassedTests']>=command['minimum_expected_tests']and result['numFailedTests']==0 and result.get('numPendingTests',0)==0,'full-capability-files-no-skipped-tests'
      actual_files=[pathlib.Path(x['name']).name for x in result['testResults']];assert sorted(actual_files)==sorted(command['required_report_files']),'all-three-capability-files-actually-run'
      phase['actual_passed_tests']=result['numPassedTests'];phase['actual_test_files']=actual_files
     for name in command.get('required_outputs',[]):assert (out/name).is_file()and(out/name).stat().st_size>0,'required-current-API-class'
    except BaseException as e:phase['result_contract_error']=str(e)[:200]
   active_rss=plan['owned_rss_bytes']
   failed=timed_out or phase['exit_code']!=0 or'result_contract_error'in phase
   phase['status']='failed'if failed else'passed'
   if failed:
    receipt['command_failures'].append({'label':command['label'],'exit_code':phase['exit_code'],'child_cap_exceeded':timed_out})
    # An independent verification job may continue only after this exact job
    # exited, its process group disappeared and ALL source/resource guards hold.
    verify();guard()
    phase['source_held_before_independent_continuation']=True
    phase['resource_observation_before_continuation']=stats()
    if owned()or any(v['group']==phase['group']for v in processes().values()):raise RuntimeError('failed-phase-owner-returned:'+command['label'])
    if command.get('abort_on_failure',False):raise RuntimeError('required-supervisor-control-failed:'+command['label'])
  if 'reviewed_generated_header_sha256' in plan:
   actual=out/'headers/org_walkthu_nativebasalt_NativeBatch.h'
   assert digest(actual)==plan['reviewed_generated_header_sha256'],'actual-javac-header-mismatch'
   receipt['generated_header_sha256']=digest(actual)
  receipt['status']='failed'if receipt['command_failures']else'passed'
  if receipt['command_failures']:receipt['error']='one-or-more-independent-verification-jobs-failed'
 except BaseException as e:receipt['error']=str(e)[:300]
 finally:
  # Scoped retained start-tick ownership, including adopted/detached children; never a broad kill.
  try:
   for sig,duration in [(signal.SIGTERM,1),(signal.SIGKILL,2)]:
    for pid,v in owned().items():
     if v['state']!='Z':
      try:os.kill(pid,sig)
      except ProcessLookupError:pass
    end=time.monotonic()+duration
    while time.monotonic()<end:
     reap()
     if not owned():break
     time.sleep(.05)
   reap();remaining=owned();receipt['remaining_owned']=[{'pid':p,'start':v['start'],'state':v['state']}for p,v in remaining.items()]
   allp=processes();receipt['group_absence']={str(g):not any(v['group']==g for v in allp.values())for g in groups}
   if remaining or not all(receipt['group_absence'].values()):receipt['status']='failed';receipt['cleanup_error']='owned-process-or-group-remains'
   if initial is not None:
    final=stats();receipt['final_resources']=final
    if final['conservative_bytes']>=LIMIT or any(final[k]!=initial[k]for k in ('oom','oom_kill','oom_group_kill')):receipt['status']='failed'
   verify(final=True);guard(final=True);receipt['source_final_held']=True;receipt['source_pre_post_held']=receipt.get('source_pre_held')is True
  except BaseException as e:receipt['status']='failed';receipt['final_error']=str(e)[:300]
  receipt.update(owned_rss_sampled_peak_bytes=own_peak,shared_conservative_sampled_peak_bytes=shared_peak,
   native_library_loaded=False,service_launched=False,binder_runtime_qualified=False)
 def terminal_observe():
  x=guard(final=True);reap();remaining=owned();allp=processes()
  absence={str(g):not any(v['group']==g for v in allp.values())for g in groups}
  if remaining or not all(absence.values()):raise RuntimeError('terminal-owned-or-group-remains')
  elapsed=time.monotonic()-started
  if elapsed>=plan['whole_cap_s']:raise RuntimeError('terminal-whole-cap')
  return {'wall_s':elapsed,'resources':x,'remaining_owned':[],'group_absence':absence}
 code=publish_checked(out,receipt,terminal_observe)
 sample_stream.flush();os.fsync(sample_stream.fileno());sample_stream.close()
 terminal_observe() # final resource/time check includes sample stream close/fsync
 return code
if __name__=='__main__':raise SystemExit(main())
