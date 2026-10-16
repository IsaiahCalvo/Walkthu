import pathlib,json,hashlib,time,subprocess,signal,os,ctypes,resource
r=pathlib.Path(__file__).parent;w=pathlib.Path('/workspace/scratch/indoor-native-capture-consumer');pp=pathlib.Path('/tmp/walkthu-native-capture-hermes-compile-plan.json');expected='3b6126c481cea2b3f6cf5b2d932782962ca88af050abbe904319e4dc71ad0b1b';start=time.monotonic();deadline=start+30;children=[];births={};plan=None
h=lambda p:hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
out={'state':'pending','passed':False,'source_commit':'4d26439','execution_cap_s':30,'cleanup_cap_s':5,'whole_cap_s':35,'steps':[],'qualification':'Compile only, no semantic assertions/runtime/bundle/device execution'}
def save():(r/'receipt.json').write_text(json.dumps(out,indent=2)+'\n')
def hashes():return {p:{'sha256':h(p),'bytes':pathlib.Path(p).stat().st_size} for p in plan['inputs']}
def table():
 data={}
 for p in pathlib.Path('/proc').iterdir():
  if p.name.isdigit():
   try:f=(p/'stat').read_text().rsplit(')',1)[1].split();data[int(p.name)]={'pid':int(p.name),'ppid':int(f[1]),'state':f[0],'birth':f[19]}
   except (OSError,ValueError,IndexError):pass
 return data
def owned():
 rows=table();found={pid:rows[pid] for pid,birth in births.items() if pid in rows and rows[pid]['birth']==birth};parents={os.getpid(),*found}
 while True:
  new={pid:row for pid,row in rows.items() if row['ppid'] in parents and pid not in found and pid!=os.getpid()}
  if not new:break
  found.update(new);parents.update(new)
 for pid,row in found.items():births[pid]=row['birth']
 return list(found.values())
def alarm(signum,frame):raise TimeoutError('30s compile phase deadline/signal')
def limit():resource.setrlimit(resource.RLIMIT_FSIZE,(16777216,16777216))
save();signal.signal(signal.SIGALRM,alarm);signal.signal(signal.SIGTERM,alarm);signal.signal(signal.SIGINT,alarm);signal.setitimer(signal.ITIMER_REAL,30)
try:
 if h(pp)!=expected:raise RuntimeError('plan identity')
 plan=json.loads(pp.read_text());(r/'plan.json').write_bytes(pp.read_bytes());out['inputs_before']=hashes();out['plan_sha256']=expected
 if out['inputs_before']!=plan['inputs']:raise RuntimeError('input identity')
 if ctypes.CDLL(None,use_errno=True).prctl(36,1,0,0,0):raise RuntimeError('subreaper unavailable')
 out['steps']=[{'stage':s['stage'],'command':[v.replace('<fresh external>',str(r)) for v in s['command']],'state':'not-executed'} for s in plan['commands']];save()
 for entry in out['steps']:
  if time.monotonic()>=deadline:raise TimeoutError('phase deadline')
  entry['state']='pending';born=time.monotonic();log=r/(entry['stage']+'.log');entry['log']=str(log);save()
  with log.open('wb') as sink:
   child=subprocess.Popen(entry['command'],cwd=w,env={**os.environ,'CI':'1'},stdin=subprocess.DEVNULL,stdout=sink,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limit);children.append(child);entry['pid']=child.pid;save()
   while child.poll() is None:
    owned()
    if time.monotonic()>=deadline:raise TimeoutError('phase deadline')
    time.sleep(.025)
  negative=entry['stage']=='invalid-syntax-negative-compile';accepted=child.returncode!=0 and child.returncode>0 if negative else child.returncode==0
  entry.update(state='passed' if accepted else 'failed',exit_code=child.returncode,expected_nonzero=negative,elapsed_s=time.monotonic()-born,log_sha256=h(log));save()
 out['state']='completed'
except BaseException as e:out.update(state='failed',error_class=type(e).__name__,error=str(e))
finally:
 signal.setitimer(signal.ITIMER_REAL,0);out['execution_elapsed_s']=time.monotonic()-start;out['original_cleanup_members']=owned();cleanup=time.monotonic();signal.signal(signal.SIGTERM,signal.SIG_IGN);signal.signal(signal.SIGINT,signal.SIG_IGN)
 while time.monotonic()-cleanup<4:
  for c in children:c.poll()
  while True:
   try:
    pid,_=os.waitpid(-1,os.WNOHANG)
    if pid==0:break
   except ChildProcessError:break
  members=owned()
  if not members:break
  for member in members:
   if member['state']!='Z':
    try:os.kill(member['pid'],signal.SIGTERM if time.monotonic()-cleanup<1 else signal.SIGKILL)
    except ProcessLookupError:pass
  time.sleep(.025)
 out['remaining_owned_members']=owned();out['cleanup_elapsed_s']=time.monotonic()-cleanup
 for entry in out['steps']:
  if entry['state']=='pending':
   c=next((c for c in children if c.pid==entry.get('pid')),None);entry.update(state='interrupted-or-failed',exit_code=c.returncode if c else None)
   if pathlib.Path(entry.get('log','')).is_file():entry['log_sha256']=h(entry['log'])
 if plan:
  try:out['inputs_after']=hashes();out['inputs_unchanged']=out.get('inputs_before')==out['inputs_after']
  except BaseException as e:out['postcheck_error']=str(e)
 outputs={}
 for p in sorted(r.glob('*.hbc')):
  b=p.read_bytes();outputs[p.name]={'sha256':h(p),'bytes':len(b),'header_hex':b[:12].hex(),'hermes_magic_valid':b[:8].hex()=='c61fbc03c103191f','bytecode_version':int.from_bytes(b[8:12],'little') if len(b)>=12 else None}
 out['outputs']=outputs;out['total_elapsed_s']=time.monotonic()-start
 out['passed']=len(out['steps'])==4 and all(v['state']=='passed' for v in out['steps']) and all(outputs.get(p,{}).get('hermes_magic_valid') for p in ['compatibility.hbc','android.hbc']) and 'invalid.hbc' not in outputs and out.get('inputs_unchanged') and not out['remaining_owned_members'] and out['execution_elapsed_s']<=30 and out['cleanup_elapsed_s']<=5 and out['total_elapsed_s']<=35
 out['state']='passed' if out['passed'] else 'failed';save();print(json.dumps(out,indent=2))
raise SystemExit(0 if out['passed'] else 1)
