import pathlib,json,hashlib,time,subprocess,signal,os,ctypes,resource
r=pathlib.Path(__file__).parent;w=pathlib.Path('/workspace/scratch/indoor-basalt-provider-eligibility');app=w/'packages/shared';deps=pathlib.Path('/workspace/scratch/indoor-runtime/node_modules');start=time.monotonic();deadline=start+110
freeze=r/'source-freeze.json';expected='82b60a6875e58bb6ca4095b2bfb0d40ef991ead3de6f77f3d51916f6152d4b6e';children=[];births={}
h=lambda p:hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
files=list(json.loads(freeze.read_text())['files'])
commands=[('new-observer-provider-tests', ['node', '/workspace/scratch/indoor-runtime/node_modules/vitest/vitest.mjs', 'run', 'src/indoor/basalt-provider-state.test.ts', '--maxWorkers=1', '--reporter=verbose', '--reporter=json', '--outputFile.json=/workspace/scratch/basalt-provider-state-focused/df93d978-ce90-41be-a4d7-4f2012f88b54/tests.json']), ('shared-types', ['node', '/workspace/scratch/indoor-runtime/node_modules/typescript/lib/tsc.js', '-p', '/workspace/scratch/indoor-basalt-provider-eligibility/packages/shared/tsconfig.json', '--noEmit', '--incremental', 'false']), ('public-and-new-leaf-es2017', ['node', '/workspace/scratch/indoor-runtime/node_modules/typescript/lib/tsc.js', '--noEmit', '--strict', '--skipLibCheck', '--target', 'ES2017', '--lib', 'esnext,dom', '--module', 'ESNext', '--moduleResolution', 'Bundler', '/workspace/scratch/basalt-provider-state-focused/df93d978-ce90-41be-a4d7-4f2012f88b54/public-entry.ts'])]
out={'evidence_tier':'Authored actual-observer-shape source controls and shared/public type checks; no estimator replay or hardware proof','declared_test_count':65,'source_commit':'53b5e9efc841948f1be5ec923ae75e350476a77c','concurrency':'Root quiet PDF singlefile and Physical page-link checks may overlap by explicit authorization; no isolated performance inference','state':'pending','execution_cap_s':110,'cleanup_cap_s':10,'whole_cap_s':120,'steps':[{'stage':n,'command':c,'state':'not-executed'}for n,c in commands],'passed':False}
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
def alarm(signum,frame):raise TimeoutError('110s execution deadline/signal')
def limit():resource.setrlimit(resource.RLIMIT_FSIZE,(67108864,67108864))
save();signal.signal(signal.SIGALRM,alarm);signal.signal(signal.SIGTERM,alarm);signal.signal(signal.SIGINT,alarm);signal.setitimer(signal.ITIMER_REAL,110)
try:
 if h(freeze)!=expected:raise RuntimeError('freeze identity')
 for path,digest in json.loads(freeze.read_text())['files'].items():
  if h(path)!=digest:raise RuntimeError('source mismatch: '+path)
 if ctypes.CDLL(None,use_errno=True).prctl(36,1,0,0,0):raise RuntimeError('subreaper unavailable')
 out['source_before']=hashes();out['tools']={str(p):h(p) for p in [deps/'vitest/package.json',deps/'vitest/vitest.mjs',deps/'typescript/package.json',deps/'typescript/lib/tsc.js']};save()
 for entry in out['steps']:
  if time.monotonic()>=deadline:raise TimeoutError('phase deadline')
  entry['state']='pending';born=time.monotonic();log=r/(entry['stage']+'.log');entry['log']=str(log);save()
  with log.open('wb') as sink:
   child=subprocess.Popen(entry['command'],cwd=app,env={**os.environ,'CI':'1','VITEST_MAX_WORKERS':'1'},stdin=subprocess.DEVNULL,stdout=sink,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limit);children.append(child);entry['pid']=child.pid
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
 out['passed']=all(e['state']=='passed' for e in out['steps']) and out['source_unchanged'] and out['tools_unchanged'] and not out['remaining_owned_members'] and out['execution_elapsed_s']<=110 and out['cleanup_elapsed_s']<=10 and out['total_elapsed_s']<=120
 out['state']='passed' if out['passed'] else 'failed';save();print(json.dumps(out,indent=2))
raise SystemExit(0 if out['passed'] else 1)
