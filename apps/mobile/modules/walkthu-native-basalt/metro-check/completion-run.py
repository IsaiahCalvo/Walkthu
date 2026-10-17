#!/usr/bin/env python3
"""Bounded cached-JVM source/API checks; never loads a native library or starts Android."""
import argparse,ctypes,hashlib,json,os,pathlib,resource,signal,subprocess,time,uuid
HERE=pathlib.Path(__file__).resolve().parent
from verification import verify_inputs
LIMIT=15*1024**3

def digest(p):return hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
def write(p,j):p.write_text(json.dumps(j,indent=2,sort_keys=True)+'\n')
def stats():
 root=pathlib.Path('/sys/fs/cgroup'); s={k:int(v)for k,v in (line.split()for line in (root/'memory.stat').read_text().splitlines())}
 events={k:int(v)for k,v in (line.split()for line in (root/'memory.events').read_text().splitlines())}
 return {'conservative_bytes':sum(s[k]for k in ['anon','shmem','kernel']),'oom':events.get('oom',0),'oom_kill':events.get('oom_kill',0),'tmp_free':__import__('shutil').disk_usage('/tmp').free,'overlay_free':__import__('shutil').disk_usage('/workspace').free}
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
 started=time.monotonic();a=argparse.ArgumentParser();a.add_argument('--plan',required=True);a.add_argument('--expected-plan-sha256',required=True);a.add_argument('--minor-reserve-bytes',required=True,type=int);args=a.parse_args()
 plan_bytes=pathlib.Path(args.plan).read_bytes();plan_sha=hashlib.sha256(plan_bytes).hexdigest()
 if plan_sha!=args.expected_plan_sha256:raise RuntimeError('source-plan-hash-mismatch')
 plan=json.loads(plan_bytes); out=pathlib.Path('/workspace/scratch/native-basalt-current-app-closure-external')/str(uuid.uuid4());out.mkdir(parents=True)
 receipt={'schema':plan.get('receipt_schema','native-basalt-android-host-api-check/v1'),'status':'failed','id':out.name,'phases':[],'remaining_owned':None,'group_absence':None,'runtime_executed':False,'source_plan_sha256':plan_sha}
 pins=plan['inputs']; groups=[]; tracked={}; current=None; initial=None; own_peak=0; shared_peak=0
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
  while True:
   try:
    pid,_,_=os.wait4(-1,os.WNOHANG)
    if pid==0:break
   except ChildProcessError:break
 def guard(final=False):
  nonlocal own_peak,shared_peak
  x=stats();o=owned();rss=sum(v['rss']for v in o.values())+processes()[os.getpid()]['rss'];own_peak=max(own_peak,rss);shared_peak=max(shared_peak,x['conservative_bytes'])
  if x['conservative_bytes']>LIMIT or x['oom']!=initial['oom']or x['oom_kill']!=initial['oom_kill']:raise RuntimeError('shared-memory-or-oom-guard')
  if rss>plan['owned_rss_bytes']or x['tmp_free']<512*1024**2 or x['overlay_free']<128*1024**2:raise RuntimeError('owned-memory-or-disk-guard')
  if sum(f.stat().st_size for f in out.rglob('*') if f.is_file())>16*1024**2:raise RuntimeError('output-cap')
  if time.monotonic()-started >= (plan['whole_cap_s'] if final else plan['work_cap_s']):raise RuntimeError('whole-cap' if final else 'work-cap')
  return x
 def verify(final=False):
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
  assert initial['oom']==0 and initial['oom_kill']==0,'historical-oom-not-zero'
  assert initial['conservative_bytes']+plan['physical_estimate_bytes']+args.minor_reserve_bytes<LIMIT,'admission-memory'
  verify();guard()
  source=pathlib.Path(plan['module_root'])
  for name,value in [('missing',''),('injected','0'*64)]:
   d=out/name;d.mkdir();(d/'BuildConfig.java').write_text('package expo.modules.walkthunativebasalt; public final class BuildConfig { '+''.join('public static final String '+k+'="'+value+'";'for k in ['NATIVE_BASALT_ARM64_SHA256','NATIVE_BASALT_X86_64_SHA256','NATIVE_BASALT_SOURCE_RECEIPT_SHA256'])+' }')
  receipt['command_failures']=[]
  for command in plan['commands']:
   guard();argv=[v.replace('{OUT}',str(out))for v in command['argv']];phase={'label':command['label'],'argv':argv,'status':'started'};receipt['phases'].append(phase)
   with (out/(command['label']+'.stdout')).open('wb')as stdout,(out/(command['label']+'.stderr')).open('wb')as stderr:
    current=subprocess.Popen(argv,stdout=stdout,stderr=stderr,start_new_session=True,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'});groups.append(current.pid);phase['group']=current.pid;t=time.monotonic();timed_out=False
    def collect_current():
     nonlocal current
     pid,status,usage=os.wait4(current.pid,os.WNOHANG)
     if not pid:return False
     code=os.waitstatus_to_exitcode(status);current.returncode=code
     phase.update(exit_code=code,wall_s=time.monotonic()-t,wait4_maxrss_kib=usage.ru_maxrss,user_s=usage.ru_utime,system_s=usage.ru_stime)
     current=None;return True
    while True:
     if collect_current():
      timed_out=phase['wall_s']>command['cap_s']
      break
     guard()
     if time.monotonic()-t>command['cap_s']:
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
   failed=timed_out or phase['exit_code']!=0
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
  verify();receipt['source_pre_post_held']=True;receipt['status']='failed'if receipt['command_failures']else'passed'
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
    if final['conservative_bytes']>LIMIT or final['oom']!=initial['oom']or final['oom_kill']!=initial['oom_kill']:receipt['status']='failed'
   verify(final=True);guard(final=True);receipt['source_final_held']=True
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
 return publish_checked(out,receipt,terminal_observe)
if __name__=='__main__':raise SystemExit(main())
