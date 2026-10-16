import pathlib,json,hashlib,time,subprocess,signal,os,ctypes,resource
r=pathlib.Path(__file__).parent;w=pathlib.Path('/workspace/scratch/indoor-arcore-consumer');app=w/'apps/mobile';deps=pathlib.Path('/workspace/scratch/indoor-runtime/node_modules');start=time.monotonic();deadline=start+80
freeze=r/'source-freeze.json';expected='57c6da1859d04d262992e30bbee0051b96adafe4aaa3c9c51c705aa67003cc85';children=[];births={}
h=lambda p:hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
files=list(json.loads(freeze.read_text())['files'])
commands=[('metadata-controller-component-composition-tests',['node',str(deps/'vitest/vitest.mjs'),'run','src/features/capture/indoor-capture-controller.test.ts','src/features/capture/IndoorCaptureSession.metadata.test.ts','src/features/capture/ArcoreIndoorSession.test.ts','--maxWorkers=1','--reporter=verbose','--reporter=json','--outputFile.json='+str(r/'tests.json')]),('full-mobile-types',['node',str(deps/'typescript/lib/tsc.js'),'--noEmit','--incremental','false'])]
out={'evidence_tier':'authored software controls and full mobile typecheck; no phone/native runtime/physical accuracy', 'declared_test_count':57,'source_commit':'337a90e45dafab236ff9f20d8fb4bda05bfd8504','types_tree_commit':'c208f48e094377ee1b4abb98746dc4ce97f9d025','concurrent_work':'Root Gradle configuration one-worker and Physical five host tests allowed; elapsed not isolated mobile performance','state':'pending','execution_cap_s':80,'cleanup_cap_s':10,'whole_cap_s':90,'steps':[{'stage':n,'command':c,'state':'not-executed'} for n,c in commands],'passed':False}
def save():(r/'receipt.json').write_text(json.dumps(out,indent=2)+'\n')
def hashes():return {p:h(w/p) for p in files}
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
def alarm(signum,frame):raise TimeoutError('80s execution deadline/signal')
def limit():resource.setrlimit(resource.RLIMIT_FSIZE,(67108864,67108864))
save();signal.signal(signal.SIGALRM,alarm);signal.signal(signal.SIGTERM,alarm);signal.signal(signal.SIGINT,alarm);signal.setitimer(signal.ITIMER_REAL,80)
try:
 if h(freeze)!=expected:raise RuntimeError('freeze identity')
 for path,row in json.loads(freeze.read_text())['files'].items():
  if h(path)!=row['sha256']:raise RuntimeError('source mismatch: '+path)
 if ctypes.CDLL(None,use_errno=True).prctl(36,1,0,0,0):raise RuntimeError('subreaper unavailable')
 out['source_before']=hashes();out['tools']={str(p):h(p) for p in [deps/'vitest/package.json',deps/'vitest/vitest.mjs',deps/'typescript/package.json',deps/'typescript/lib/tsc.js']};save()
 for entry in out['steps']:
  if time.monotonic()>=deadline:raise TimeoutError('phase deadline')
  entry['state']='pending';born=time.monotonic();log=r/(entry['stage']+'.log');entry['log']=str(log);save()
  with log.open('wb') as sink:
   child=subprocess.Popen(entry['command'],cwd=(pathlib.Path('/workspace/scratch/indoor-native-viewer/apps/mobile') if entry['stage']=='full-mobile-types' else app),env={**os.environ,'CI':'1','VITEST_MAX_WORKERS':'1'},stdin=subprocess.DEVNULL,stdout=sink,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limit);children.append(child);entry['pid']=child.pid
   while child.poll() is None:
    owned()
    if time.monotonic()>=deadline:raise TimeoutError('phase deadline')
    time.sleep(.1)
   entry.update(state='passed' if child.returncode==0 else 'failed',exit_code=child.returncode,elapsed_s=time.monotonic()-born,log_sha256=h(log));save()
  if child.returncode!=0:raise RuntimeError(entry['stage']+' failed; stopping without retry')
 out['state']='completed'
except BaseException as e:out.update(state='failed',error_class=type(e).__name__,error=str(e))
finally:
 signal.setitimer(signal.ITIMER_REAL,0);out['execution_elapsed_s']=time.monotonic()-start;out['original_cleanup_members']=owned();cleanup=time.monotonic();signal.signal(signal.SIGTERM,signal.SIG_IGN);signal.signal(signal.SIGINT,signal.SIG_IGN)
 while time.monotonic()-cleanup<9:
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
    try:os.kill(member['pid'],signal.SIGTERM if time.monotonic()-cleanup<2 else signal.SIGKILL)
    except ProcessLookupError:pass
  time.sleep(.1)
 out['remaining_owned_members']=owned();out['cleanup_elapsed_s']=time.monotonic()-cleanup
 for entry in out['steps']:
  if entry['state']=='pending':
   c=next((c for c in children if c.pid==entry.get('pid')),None);entry.update(state='interrupted-or-failed',exit_code=c.returncode if c else None)
   if entry.get('log') and pathlib.Path(entry['log']).exists():entry['log_sha256']=h(entry['log'])
 out['tools_after']={p:h(p) for p in out.get('tools',{})};out['tools_unchanged']=out.get('tools')==out['tools_after'];out['source_after']=hashes();out['source_unchanged']=out.get('source_before')==out['source_after'];out['total_elapsed_s']=time.monotonic()-start
 out['passed']=all(e['state']=='passed' for e in out['steps']) and out['source_unchanged'] and out['tools_unchanged'] and not out['remaining_owned_members'] and out['execution_elapsed_s']<=80 and out['cleanup_elapsed_s']<=10 and out['total_elapsed_s']<=90
 out['state']='passed' if out['passed'] else 'failed';save();print(json.dumps(out,indent=2))
raise SystemExit(0 if out['passed'] else 1)
