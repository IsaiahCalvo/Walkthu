import pathlib,json,hashlib,time,subprocess,signal,os,ctypes,resource
r=pathlib.Path(__file__).parent;w=pathlib.Path('/workspace/scratch/indoor-arcore-consumer');app=w/'apps/mobile';deps=pathlib.Path('/workspace/scratch/indoor-runtime/node_modules');start=time.monotonic();deadline=start+80
freeze=w/'docs/research/arcore-consumer-source/source-freeze.json';expected='c4c2ee798ea502e099c13dcdd77078e45740d3c6a286d6ed1fdce2f076a2cdf5';children=[];births={}
h=lambda p:hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
files=[p['path'] for p in json.loads(freeze.read_text())['owned']]+['apps/mobile/tsconfig.json','apps/mobile/vitest.config.ts','apps/mobile/package.json','package-lock.json','apps/mobile/modules/walkthu-arcore-pose/index.ts','packages/shared/src/indoor/engine.ts','packages/shared/src/indoor/types.ts','packages/shared/src/indoor/registration.ts']
files += [str(pathlib.Path('/workspace/scratch/indoor-runtime/packages/shared/src')/p) for p in ['index.ts','indoor/types.ts','indoor/engine.ts','indoor/registration.ts']]
files=list(dict.fromkeys(files))
commands=[('arcore-normalizer-handoff-component-tests',['node',str(deps/'vitest/vitest.mjs'),'run','src/features/capture/arcore-pose-consumer.test.ts','src/features/capture/arcore-camera-handoff.test.ts','src/features/capture/ArcoreIndoorSession.test.ts','--maxWorkers=1','--reporter=verbose','--reporter=json','--outputFile.json='+str(r/'tests.json')]),('full-mobile-types',['node',str(deps/'typescript/lib/tsc.js'),'--noEmit','--incremental','false'])]
out={'evidence_tier':'authored actual shared engine/RN composition controls and full mobile typecheck; no phone/ARCore runtime/hardware accuracy','declared_test_count':29,'source_commit':'b5ec17b06a2be3c1754cb555ab222a4e7ffd1fde','state':'pending','execution_cap_s':80,'cleanup_cap_s':10,'whole_cap_s':90,'steps':[{'stage':n,'command':c,'state':'not-executed'} for n,c in commands],'passed':False}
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
 for row in json.loads(freeze.read_text())['owned']:
  if h(w/row['path'])!=row['sha256']:raise RuntimeError('source mismatch: '+row['path'])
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
 out['passed']=all(e['state']=='passed' for e in out['steps']) and out['source_unchanged'] and out['tools_unchanged'] and not out['remaining_owned_members'] and out['execution_elapsed_s']<=80 and out['cleanup_elapsed_s']<=10 and out['total_elapsed_s']<=90
 out['state']='passed' if out['passed'] else 'failed';save();print(json.dumps(out,indent=2))
raise SystemExit(0 if out['passed'] else 1)
