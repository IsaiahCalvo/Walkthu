import pathlib,json,hashlib,time,subprocess,signal,os,ctypes,resource
r=pathlib.Path(__file__).parent
w=pathlib.Path('/workspace/scratch/indoor-native-capture-consumer')
plan_path=pathlib.Path('/tmp/walkthu-native-capture-metro-config-export-plan.json')
plan_sha='5f0d247cf3a83c69cd6ac77ce1997d924fc3c329ef342846a46f9cacb5faa7fa'
start=time.monotonic();deadline=start+180;children=[];births={}
h=lambda p:hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
out={'state':'pending-preflight','passed':False,'source_commit':'f98cccd248672b0d76bab520bb2c34672c829df1','product_commit':'17c12e884c7a23259c9e93fbf2de99407b54098f','execution_cap_s':180,'cleanup_cap_s':10,'whole_cap_s':190,'steps':[{'stage':'metro-android-export','state':'not-executed'}]}
plan=None
def save():(r/'receipt.json').write_text(json.dumps(out,indent=2)+'\n')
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
def hashes():return {p:h(w/p) for p in plan['source_pins']}
def toolhashes():return {p:h(p) for p in plan['tools']}
def dependencyhashes():
 spec=plan['dependency_environment_repair']
 if h(spec['receipt_path'])!=spec['receipt_sha256'] or h(spec['file_inventory_path'])!=spec['file_inventory_sha256']:raise RuntimeError('dependency repair receipt/inventory mismatch')
 expected=json.loads(pathlib.Path(spec['file_inventory_path']).read_text());results={}
 for label in ['actual_local_node_modules','original_nested_cache']:
  root=pathlib.Path(spec[label]);actual={}
  if label=='actual_local_node_modules' and root.is_symlink():raise RuntimeError('local dependency tree became symlink')
  for p in sorted(root.rglob('*')):
   if '.vite' in p.relative_to(root).parts:continue
   if p.is_symlink():raise RuntimeError('nested dependency symlink')
   if p.is_file():actual[str(p.relative_to(root))]={'sha256':h(p),'bytes':p.stat().st_size}
  if actual!=expected:raise RuntimeError(label+' byte identity mismatch')
  results[label]={'files':len(actual),'bytes':sum(v['bytes'] for v in actual.values()),'exact_inventory_sha256':spec['file_inventory_sha256']}
 return results
def alarm(signum,frame):raise TimeoutError('180s deadline/signal')
def limit():resource.setrlimit(resource.RLIMIT_FSIZE,(67108864,67108864))
save();signal.signal(signal.SIGALRM,alarm);signal.signal(signal.SIGTERM,alarm);signal.signal(signal.SIGINT,alarm);signal.setitimer(signal.ITIMER_REAL,180)
try:
 if h(plan_path)!=plan_sha:raise RuntimeError('plan identity')
 plan=json.loads(plan_path.read_text());out['plan_sha256']=plan_sha
 (r/'plan.json').write_bytes(plan_path.read_bytes())
 out['source_before']=hashes();out['tools_before']=toolhashes();out['dependencies_before']=dependencyhashes();save()
 if out['source_before']!=plan['source_pins'] or out['tools_before']!=plan['tools']:raise RuntimeError('source/tool identity mismatch')
 if subprocess.check_output(['git','rev-parse','HEAD'],cwd=w,text=True).strip()!=plan['source_commit']:raise RuntimeError('Git source commit mismatch')
 if ctypes.CDLL(None,use_errno=True).prctl(36,1,0,0,0):raise RuntimeError('subreaper unavailable')
 (r/'tmp').mkdir()
 entry=out['steps'][0];command=[a.replace('<external fresh UUID>',str(r)) for a in plan['command']]
 overrides={k:v.replace('<external fresh UUID>',str(r)) for k,v in plan['environment_overrides'].items()}
 entry.update(state='pending',command=command,environment_overrides=overrides,cwd=plan['cwd']);save();born=time.monotonic();log=r/'metro.log'
 with log.open('wb') as sink:
  child=subprocess.Popen(command,cwd=plan['cwd'],env={**os.environ,**overrides},stdin=subprocess.DEVNULL,stdout=sink,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limit);children.append(child);entry['pid']=child.pid;save()
  while child.poll() is None:
   owned()
   if time.monotonic()>=deadline:raise TimeoutError('phase deadline')
   time.sleep(.1)
 entry.update(state='passed' if child.returncode==0 else 'failed',exit_code=child.returncode,elapsed_s=time.monotonic()-born,log_sha256=h(log));save()
 if child.returncode!=0:raise RuntimeError('Metro failed; no retry/source edits')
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
   if (r/'metro.log').exists():entry['log_sha256']=h(r/'metro.log')
 if plan:
  try:
   out['source_after']=hashes();out['tools_after']=toolhashes();out['dependencies_after']=dependencyhashes();out['dependencies_unchanged']=out.get('dependencies_before')==out['dependencies_after'];out['source_unchanged']=out.get('source_before')==out['source_after'];out['tools_unchanged']=out.get('tools_before')==out['tools_after']
  except BaseException as e:out['postcheck_error']=str(e)
 dist=r/'dist';artifacts={}
 if dist.exists():
  for p in sorted(dist.rglob('*')):
   if p.is_file():artifacts[str(p.relative_to(dist))]={'sha256':h(p),'bytes':p.stat().st_size}
 out['dist_artifacts']=artifacts;out['dist_count']=len(artifacts);out['dist_bytes']=sum(v['bytes'] for v in artifacts.values())
 out['total_elapsed_s']=time.monotonic()-start
 out['passed']=all(e['state']=='passed' for e in out['steps']) and out.get('source_unchanged') and out.get('tools_unchanged') and out.get('dependencies_unchanged') and not out['remaining_owned_members'] and out['execution_elapsed_s']<=180 and out['cleanup_elapsed_s']<=10 and out['total_elapsed_s']<=190 and bool(artifacts)
 out['state']='passed' if out['passed'] else 'failed';save();print(json.dumps(out,indent=2))
raise SystemExit(0 if out['passed'] else 1)
