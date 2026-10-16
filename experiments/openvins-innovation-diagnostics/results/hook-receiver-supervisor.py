import time
STARTED=time.monotonic()
import hashlib,json,os,signal,subprocess,sys,uuid
from pathlib import Path
ROOT=Path('/workspace/scratch/indoor-openvins-innovations');HERE=ROOT/'experiments/openvins-innovation-diagnostics/output_receiver';EXT=Path('/workspace/scratch/openvins-innovation-external')
CAP=20;DEADLINE=STARTED+CAP;PYTHON='/workspace/scratch/rgbd-odometry-venv/bin/python'
CAPTURE=EXT/'hook-capture-attempts/3227d647-d325-4b9e-9fc6-21e43a9dde73/receipt.json'
SUP=EXT/'hook-post-capture-supervision/d0599612-a695-4502-b7e1-5d293359b5ee'
RUN=EXT/'receiver-attempts'/str(uuid.uuid4());RUN.mkdir(parents=True)
OUTPUT=EXT/'hook-capture-display.json';groups=set();known=set();process=None;before={}
result={'schema':'walkthu-openvins-receiver-actual-v1','status':'pending','cap_s':CAP,'commands':[],'no_children_remaining':None,'new_native_or_numerical_commands':0,'provider_eligible':False}
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def write(p,row):
 data=(json.dumps(row,indent=2,allow_nan=False)+'\n').encode()
 with p.open('wb') as f:f.write(data);f.flush();os.fsync(f.fileno())
 fd=os.open(p.parent,os.O_RDONLY|os.O_DIRECTORY)
 try:os.fsync(fd)
 finally:os.close(fd)
 return hashlib.sha256(data).hexdigest()
def rows():
 out={}
 for p in Path('/proc').iterdir():
  if not p.name.isdigit():continue
  try:
   raw=(p/'stat').read_text();v=raw[raw.rfind(')')+2:].split();out[int(p.name)]={'state':v[0],'ppid':int(v[1]),'group':int(v[2])}
  except (OSError,ValueError,IndexError):pass
 return out
def observe():
 observed=rows()
 if process:
  current={process.pid}
  while True:
   children={pid for pid,r in observed.items() if r['ppid'] in current}-current
   if not children:break
   current.update(children)
  known.update(current)
  for pid in known:
   if pid in observed:groups.add(observed[pid]['group'])
 return observed
def kill(sig):
 for group in groups:
  try:os.killpg(group,sig)
  except ProcessLookupError:pass
def run(command,name):
 global process
 remaining=DEADLINE-2-time.monotonic()
 if remaining<=0:raise ValueError('No remaining shared20s command allowance')
 argv=['/usr/bin/timeout','--signal=TERM','--kill-after=1s',str(remaining)+'s',*command]
 row={'argv':argv,'started':False};result['commands'].append(row);started=time.monotonic()
 with (RUN/(name+'.log')).open('xb') as f:
  process=subprocess.Popen(argv,cwd=ROOT,env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1',OMP_NUM_THREADS='1',OPENBLAS_NUM_THREADS='1',BLAS_NUM_THREADS='1'),stdout=f,stderr=subprocess.STDOUT,start_new_session=True)
  groups.add(process.pid);row.update(started=True,pid=process.pid);write(RUN/'receipt.json',result)
  while process.poll() is None:
   observe()
   if time.monotonic()>=DEADLINE-2 or f.tell()>1024**2:raise ValueError('Shared20s command/log cap')
   time.sleep(.01)
 observe();row.update(exit_code=process.returncode,wall_s=time.monotonic()-started,log_sha256=sha(RUN/(name+'.log')))
 if process.returncode!=0:raise ValueError(name+' command failed')
try:
 assert sys.executable==PYTHON and sys.version=='3.12.14 (main, Aug 25 2026, 14:00:49) [Clang 22.1.3 ]'
 assert sha(Path(sys.executable).resolve())=='fa67443527ed9647f760d807e2a38f26340757123e643c4639cf273ed15d5ea7'
 assert sha(HERE/'source-freeze.json')=='d26f9011502616459070ccb9c71e83721b9ed42c53d2ca4240336f46721e3425'
 frozen=json.loads((HERE/'source-freeze.json').read_bytes())
 for name,digest in frozen['files'].items():assert sha(HERE/name)==digest;before[str(HERE/name)]=digest
 assert sha(SUP/'bootstrap-terminal.stdout.json')=='d92cd3997bdfcb61ad6fbc85f84bf9b260c2abd9108cf4d14192216ea11a04a4'
 assert sha(SUP/'receipt.json')=='b5a9f1f772fa9cd4d04f8ca464a009c955f7a073aa7d03511289ee7017dc16f8'
 terminal=json.loads((SUP/'bootstrap-terminal.stdout.json').read_bytes());assert terminal['receipt']==str(CAPTURE) and sha(CAPTURE)==terminal['receipt_sha256'] and terminal['status']=='completed-diagnostics' and terminal['within_budget'] is True
 capture=json.loads(CAPTURE.read_bytes());assert capture['no_children_remaining'] is True and capture['native_failures']==0 and capture['diagnostic_failures']==0
 for p in (HERE/'source-freeze.json',SUP/'bootstrap-terminal.stdout.json',SUP/'receipt.json',SUP/'terminal.json',SUP/'outer-final.stdout.json',CAPTURE):before[str(p)]=sha(p)
 for case in capture['cases']:
  p=Path(case['diagnostics']['summary_path']);assert sha(p)==case['diagnostics']['summary_sha256'];before[str(p)]=sha(p)
 result.update(source_freeze_sha256=sha(HERE/'source-freeze.json'),capture_receipt_sha256=sha(CAPTURE),capture_terminal_sha256=sha(SUP/'bootstrap-terminal.stdout.json'),supervisor_sha256=sha(__file__),python_version=sys.version,python_executable_sha256=sha(Path(sys.executable).resolve()),timeout_sha256=sha('/usr/bin/timeout'),source_metadata_pre_pins=before)
 run([PYTHON,'-m','unittest','discover','-s',str(HERE),'-p','test_receive_capture.py','-v'],'controls')
 controls=(RUN/'controls.log').read_bytes();assert b'Ran 5 tests' in controls and b'\nOK\n' in controls
 result['authored_controls_passed']=5
 run([PYTHON,str(HERE/'receive_capture.py'),'--receipt',str(CAPTURE),'--receipt-sha256',terminal['receipt_sha256'],'--output',str(OUTPUT)],'receiver')
 observed=json.loads((RUN/'receiver.log').read_bytes());assert observed['within20s'] is True and observed['provider_eligible'] is False and observed['sha256']==sha(OUTPUT)
 result.update(receiver_terminal=observed,output_sha256=sha(OUTPUT),output=str(OUTPUT),source_metadata_after_equal=all(sha(p)==digest for p,digest in before.items()))
 assert result['source_metadata_after_equal'];result['status']='passed'
except Exception as error:result.update(status='failed',failure_type=type(error).__name__,failure=str(error))
finally:
 observe();kill(signal.SIGTERM)
 end=min(DEADLINE-1,time.monotonic()+.2)
 if process:
  while process.poll() is None and time.monotonic()<end:time.sleep(.01)
 kill(signal.SIGKILL)
 if process:
  try:process.wait(timeout=max(.01,min(.2,DEADLINE-.5-time.monotonic())))
  except subprocess.TimeoutExpired:result['cleanup_unknown']=True
 observed=observe();remaining=[{'pid':p,**r} for p,r in observed.items() if r['group'] in groups]
 result.update(groups=sorted(groups),remaining_members=remaining,no_children_remaining=not remaining,wall_s=time.monotonic()-STARTED,persisted_wall_is_lower_bound=True)
 if remaining or result['wall_s']>CAP:result['status']='failed'
 receipt_sha=write(RUN/'receipt.json',result)
 terminal={'status':result['status'],'receipt':str(RUN/'receipt.json'),'receipt_sha256':receipt_sha,'actual_postwrite_wall_s':time.monotonic()-STARTED,'no_children_remaining':result['no_children_remaining']}
 terminal_sha=write(RUN/'terminal.json',terminal);actual=time.monotonic()-STARTED
 print(json.dumps({'status':result['status'] if actual<=CAP else 'failed','attempt':str(RUN),'actual_final_postwrite_wall_s':actual,'within20s':actual<=CAP,'no_children_remaining':result['no_children_remaining'],'authored_controls_passed':result.get('authored_controls_passed'),'receipt_sha256':receipt_sha,'terminal_sha256':terminal_sha,'output_sha256':result.get('output_sha256'),'failure':result.get('failure')}),flush=True)
