"""Independent scoped caller; actual execution requires parent-issued admission."""
import hashlib,json,os,pathlib,signal,subprocess,sys,time
START=time.monotonic(); H=pathlib.Path(__file__).resolve().parent
PLAN=H/'plan.json'; EXPECTED='28b9fab42b466534138dfe2e32a4693aab570e4f9ddd14566243fc95fd1f7868'
RUN=pathlib.Path('/workspace/scratch/indoor-final-gate-v18-current/docs/research/native-witness-compat-check/run.py')
def sha(p):return hashlib.file_digest(p.open('rb'),'sha256').hexdigest()
def stat(pid):
 try:
  a=pathlib.Path('/proc',str(pid),'stat').read_text();v=a[a.rfind(')')+2:].split();return {'pid':pid,'start':v[19],'group':int(v[2]),'state':v[0]}
 except FileNotFoundError:return None
def absent_group(g):
 try:os.killpg(g,0);return False
 except ProcessLookupError:return True
 except PermissionError:return None
assert sha(PLAN)==EXPECTED
adm=H/'admission.json';j=json.loads(adm.read_bytes());assert j['released'] is True and j['plan_sha256']==EXPECTED
args=['/bin/bash','-c','time -p "$@"','compat-focused','/usr/bin/timeout','--signal=TERM','--kill-after=5s','185s','/usr/bin/taskset','-c','1',sys.executable,'-B',str(RUN),'--plan',str(PLAN),'--expected-plan-sha256',EXPECTED,'--minor-reserve-bytes','1342177280','--admission',str(adm),'--admission-sha256',sha(adm)]
r={'schema':'native-witness-compat-independent-caller/v1','plan_sha256':EXPECTED,'caller_source_sha256':sha(pathlib.Path(__file__)),'runner_sha256':sha(RUN),'argv':args,'caller':stat(os.getpid()),'status':'failed-or-unknown'};p=None
with (H/'stdout.log').open('xb')as out,(H/'stderr-time.log').open('xb')as err:
 try:
  t=time.monotonic();p=subprocess.Popen(args,stdout=out,stderr=err,start_new_session=True);r['child']=stat(p.pid)
  r['actual_exit']=p.wait(timeout=195);r['command_observed_whole_s']=time.monotonic()-t
 except BaseException as e:
  r['error']=str(e)[:300]
  if p is not None and p.poll()is None:
   for sig,cap in [(signal.SIGTERM,2),(signal.SIGKILL,2)]:
    try:os.killpg(p.pid,sig)
    except ProcessLookupError:pass
    try:r['actual_exit']=p.wait(timeout=cap);break
    except subprocess.TimeoutExpired:continue
r['child_current']=stat(p.pid)if p else None;r['child_group_absent']=absent_group(p.pid)if p else None
r['plan_post_held']=sha(PLAN)==EXPECTED;r['runner_post_held']=sha(RUN)==r['runner_sha256']
r['observer_elapsed_s_lower_bound_before_receipt']=time.monotonic()-START
r['actual_tool_exit_and_complete_external_Bash_still_required']=True
r['status']='passed-observed-child-terminal'if r.get('actual_exit')==0 and r.get('command_observed_whole_s',999)<180 and r['child_current']is None and r['child_group_absent']is True and r['plan_post_held']and r['runner_post_held']else'failed-or-unknown'
(H/'caller.json').write_text(json.dumps(r,indent=2)+'\n');print(json.dumps({'caller':str(H/'caller.json'),'status':r['status'],'actual_exit':r.get('actual_exit'),'whole_s_lower_bound':time.monotonic()-START}),flush=True)
raise SystemExit(0 if r['status']=='passed-observed-child-terminal'else 1)
