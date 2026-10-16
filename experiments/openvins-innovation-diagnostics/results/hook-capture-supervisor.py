import time
STARTED=time.monotonic()
import hashlib,json,os,re,signal,subprocess,sys,uuid
from pathlib import Path
ROOT=Path('/workspace/scratch/indoor-openvins-innovations')
HERE=ROOT/'experiments/openvins-innovation-diagnostics/continuation/post_capture'
DIAG=HERE.parent.parent
CAP=1080
EXTERNAL=Path('/workspace/scratch/openvins-innovation-external')
BINDING=EXTERNAL/'hook-post-capture-release.json'
BINDING_SHA='ba0ab2e9e1fe4576c3fd6cf8b8349ca6b1a5e489aadc6e64c712b1e74ccedac7'
FREEZE_SHA='e6b9519d1ada7c5115e728976154e8a4195435ec42bac4dfead2e07a1329f7db'
ACK_SHA='98bb0450273a505be6adeaa417569297da07f9be86e78a461172792cf65ec256'
SUPERVISION=EXTERNAL/'hook-post-capture-supervision'/str(uuid.uuid4())
SUPERVISION.mkdir(parents=True)
result={'schema':'walkthu-openvins-innovation-hook-post-capture-outer-v1','status':'pending','cap_s':CAP,'source_freeze_sha256':FREEZE_SHA,'binding_sha256':BINDING_SHA,'source_ack_sha256':ACK_SHA,'started':False,'exit_code':None,'timed_out':False,'groups':[],'no_children_remaining':None,'public_capture_authorized_only_after_root_cpu_lease':True}
process=None;groups=set();known=set();before={}
def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()
def publish(path,row):
 data=(json.dumps(row,indent=2,allow_nan=False)+'\n').encode()
 with path.open('wb') as stream:stream.write(data);stream.flush();os.fsync(stream.fileno())
 fd=os.open(path.parent,os.O_RDONLY|os.O_DIRECTORY)
 try:os.fsync(fd)
 finally:os.close(fd)
 return hashlib.sha256(data).hexdigest()
def proc_rows():
 rows={}
 for path in Path('/proc').iterdir():
  if not path.name.isdigit():continue
  try:
   text=(path/'stat').read_text();tail=text[text.rfind(')')+2:].split();rows[int(path.name)]={'state':tail[0],'ppid':int(tail[1]),'group':int(tail[2])}
  except (OSError,ValueError,IndexError):pass
 return rows
def observe():
 rows=proc_rows()
 if process:
  descendants={process.pid}
  while True:
   children={pid for pid,row in rows.items() if row['ppid'] in descendants}-descendants
   if not children:break
   descendants.update(children)
  known.update(descendants)
  for pid in known:
   if pid in rows:groups.add(rows[pid]['group'])
 return rows
def signal_groups(sig):
 for group in groups:
  try:os.killpg(group,sig)
  except ProcessLookupError:pass
try:
 assert sys.executable=='/workspace/scratch/rgbd-odometry-venv/bin/python'
 assert sha(HERE/'freeze.json')==FREEZE_SHA
 freeze=json.loads((HERE/'freeze.json').read_bytes())
 assert sha(BINDING)==BINDING_SHA
 assert sha(EXTERNAL/'hook-post-capture-source-review.json')==ACK_SHA
 assert sha(EXTERNAL/'hook-postchecks-root-acceptance.json')=='9f1b4ae747b69b49a29c38b389bf4175c5b8a076a887604da6c15d47ed10fe04'
 diag=json.loads((DIAG/'source-freeze.json').read_bytes())
 expected=diag['interpreter'];assert sys.version==expected['version'];assert sha(expected['resolved'])==expected['resolved_executable_sha256'];assert sha(expected['venv_config'])==expected['venv_config_sha256']
 for base,pins in ((HERE,freeze['source_files']),(DIAG.parent/'openvins-calibration',freeze['legacy_source_files']),(DIAG,diag['owned_files'])):
  for name,digest in pins.items():
   path=base/name;assert sha(path)==digest;before[str(path)]=digest
 before[str(ROOT/freeze['report']['path'])]=freeze['report']['sha256'];assert sha(ROOT/freeze['report']['path'])==freeze['report']['sha256']
 result.update(actual_supervisor_python_version=sys.version,interpreter=expected,source_pins_verified=len(before),bootstrap_sha256=sha(HERE/'capture_bootstrap.py'),timeout_sha256=sha('/usr/bin/timeout'),supervisor_sha256=sha(__file__))
 command=['/usr/bin/timeout','--signal=TERM','--kill-after=2s','1085s',sys.executable,str(HERE/'capture_bootstrap.py'),'--freeze-sha256',FREEZE_SHA,'--binding',str(BINDING),'--binding-sha256',BINDING_SHA,'--execute']
 result.update(argv=command,cwd=str(ROOT),prelaunch_wall_s=time.monotonic()-STARTED)
 assert time.monotonic()-STARTED<3
 env=os.environ.copy();env.update(PYTHONDONTWRITEBYTECODE='1',OMP_NUM_THREADS='1',OPENBLAS_NUM_THREADS='1',BLAS_NUM_THREADS='1')
 log=SUPERVISION/'entry.log'
 with log.open('xb') as stream:
  process=subprocess.Popen(command,cwd=ROOT,env=env,stdout=stream,stderr=subprocess.STDOUT,start_new_session=True)
  groups.add(process.pid);result.update(started=True,pid=process.pid)
  publish(SUPERVISION/'receipt.json',result)
  while process.poll() is None:
   observe()
   if time.monotonic()-STARTED>=1078 or log.stat().st_size>1024**2:
    result['timed_out']=True;break
   time.sleep(.025)
 observe()
except Exception as error:
 result.update(failure_type=type(error).__name__,failure=str(error))
finally:
 if process:
  observe();signal_groups(signal.SIGTERM)
  end=min(STARTED+1078.5,time.monotonic()+.25)
  while process.poll() is None and time.monotonic()<end:time.sleep(.01)
  signal_groups(signal.SIGKILL)
  try:process.wait(timeout=max(.01,min(.5,STARTED+1079-time.monotonic())))
  except subprocess.TimeoutExpired:result['cleanup_unknown']=True
  result['exit_code']=process.poll()
 rows=observe();members=[{'pid':pid,**row} for pid,row in rows.items() if row['group'] in groups]
 result.update(groups=sorted(groups),remaining_members=members,no_children_remaining=not members)
 try:
  if process:
   data=(SUPERVISION/'entry.log').read_bytes();result.update(log_sha256=hashlib.sha256(data).hexdigest(),log_bytes=len(data))
   terminals=[]
   for line in data.splitlines(keepends=True):
    if line.startswith(b'{'):
     try:
      value=json.loads(line)
      if value.get('schema')=='walkthu-openvins-innovation-terminal-v1':terminals.append((line,value))
     except (ValueError,TypeError):pass
   assert len(terminals)==1,'Mandatory unique bootstrap terminal absent'
   raw,terminal=terminals[0];(SUPERVISION/'bootstrap-terminal.stdout.json').write_bytes(raw)
   result.update(bootstrap_terminal=terminal,bootstrap_terminal_stdout_sha256=hashlib.sha256(raw).hexdigest())
   assert sha(terminal['receipt'])==terminal['receipt_sha256']
   actual=json.loads(Path(terminal['receipt']).read_bytes())
   assert actual['status']=='completed-diagnostics' and actual['phase']=='hook-capture'
   assert actual['adapter_controls']['ran']==4 and actual['adapter_controls']['passed'] is True and actual['adapter_controls']['skipped']==0
   assert actual['original_hook_build_status']=='failed' and actual['original_hook_method_charged_wall_s']==187.853919813002
   assert actual['query_denominator']==601 and actual['warmup_denominator']==401 and actual['suffix_denominator']==200
   assert len(actual['cases'])==6 and actual['no_children_remaining'] is True
   assert actual['reference_K_GT_pose_labels_opened'] is False and actual['seed_selected'] is None and actual['metric_provider_qualified'] is False
   assert all(case['execution'].get('started') is True and case['execution'].get('no_children_remaining') is True for case in actual['cases'])
   result.update(native_failures=actual['native_failures'],diagnostic_failures=actual['diagnostic_failures'],all_native_commands_succeeded=actual['all_native_commands_succeeded'])
   assert terminal['status']=='completed-diagnostics' and terminal['within_budget'] is True and terminal['whole_stage_wall_s']<=1080
   assert all(sha(path)==digest for path,digest in before.items())
   assert sha(HERE/'freeze.json')==FREEZE_SHA and sha(BINDING)==BINDING_SHA
   assert sha(EXTERNAL/'hook-post-capture-source-review.json')==ACK_SHA
   assert sha(EXTERNAL/'hook-postchecks-root-acceptance.json')=='9f1b4ae747b69b49a29c38b389bf4175c5b8a076a887604da6c15d47ed10fe04'
   assert result['exit_code']==0 and not result['timed_out'] and result['no_children_remaining']
   result['status']='passed'
 except Exception as error:result.update(status='failed',failure_type=type(error).__name__,failure=str(error))
 result.update(wall_s=time.monotonic()-STARTED,persisted_wall_is_lower_bound=True,mandatory_postwrite_terminal_required=True)
 if result['status']=='pending':result['status']='failed'
 receipt_hash=publish(SUPERVISION/'receipt.json',result)
 wall=time.monotonic()-STARTED
 terminal={'receipt':str(SUPERVISION/'receipt.json'),'receipt_sha256':receipt_hash,'status':result['status'] if wall<=CAP else 'failed','actual_after_receipt_write_wall_s':wall,'within1080s':wall<=CAP,'no_children_remaining':result['no_children_remaining'],'exit_code':result['exit_code']}
 publish(SUPERVISION/'terminal.json',terminal)
 final_wall=time.monotonic()-STARTED
 print(json.dumps({'supervision':str(SUPERVISION),'status':terminal['status'] if final_wall<=CAP else 'failed','actual_final_postwrite_wall_s':final_wall,'within1080s':final_wall<=CAP,'no_children_remaining':result['no_children_remaining'],'exit_code':result['exit_code'],'outer_receipt_sha256':receipt_hash,'outer_terminal_sha256':sha(SUPERVISION/'terminal.json'),'bootstrap_terminal_stdout_sha256':result.get('bootstrap_terminal_stdout_sha256'),'failure':result.get('failure'),'native_failures':result.get('native_failures'),'diagnostic_failures':result.get('diagnostic_failures'),'all_native_commands_succeeded':result.get('all_native_commands_succeeded')},allow_nan=False),flush=True)
