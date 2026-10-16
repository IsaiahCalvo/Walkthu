import ctypes,hashlib,json,os,pathlib,resource,selectors,signal,subprocess,time
ROOT=pathlib.Path('/workspace/scratch/indoor-annotation-fixture');OUT=pathlib.Path('/tmp/walkthu-archive-flush-fix-f339b607-2072-4d63-9f22-26ea8fda5783/green');NODE=pathlib.Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
MIB=1024**2;CAP=min(100., 180.-(time.monotonic()-json.loads(pathlib.Path('/tmp/walkthu-archive-flush-fix-f339b607-2072-4d63-9f22-26ea8fda5783/batch.json').read_text())['start_monotonic']));EXEC=min(90.,CAP-10.);START=time.monotonic();ctypes.CDLL(None).prctl(36,1,0,0,0)
def write(name,obj):(OUT/name).write_text(json.dumps(obj,indent=2)+'\n')
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def free(p):s=os.statvfs(p);return s.f_bavail*s.f_frsize
def resource_snapshot():
 stat=dict(x.split() for x in pathlib.Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());events={k:int(v) for k,v in (x.split() for x in pathlib.Path('/sys/fs/cgroup/memory.events').read_text().splitlines())}
 return {'wall_s':time.monotonic()-START,'overlay_free_bytes':free(ROOT),'tmp_free_bytes':free(OUT),'anon_shmem_kernel_bytes':sum(int(stat[k]) for k in ('anon','shmem','kernel')),'memory_events':events}
def cache_size():
 total=0
 for p in CACHE:
  if p.exists():
   for f in p.rglob('*'):
    try:
     if f.is_file():total+=f.stat().st_size
    except FileNotFoundError:pass
 return total
def owned(group):
 rows=[]
 for p in pathlib.Path('/proc').iterdir():
  if not p.name.isdigit():continue
  try:
   raw=(p/'stat').read_text();v=raw[raw.rfind(')')+2:].split();rows.append({'pid':int(p.name),'ppid':int(v[1]),'group':int(v[2]),'state':v[0]})
  except (FileNotFoundError,ProcessLookupError,PermissionError):pass
 ids={os.getpid()};found=[]
 while True:
  added=[r for r in rows if r['pid'] not in ids and (r['ppid'] in ids or r['group']==group)]
  if not added:break
  found.extend(added);ids.update(r['pid'] for r in added)
 return found
def terminate(group):
 try:os.killpg(group,signal.SIGTERM)
 except ProcessLookupError:pass
 for r in owned(group):
  try:os.kill(r['pid'],signal.SIGTERM)
  except ProcessLookupError:pass
CACHE=[pathlib.Path('/workspace/scratch/indoor-runtime/node_modules/.vite-temp'),pathlib.Path('/workspace/scratch/indoor-runtime/node_modules/.vite'),pathlib.Path('/workspace/scratch/indoor-runtime/apps/web/node_modules/.vite')]
plan=json.loads((OUT/'plan.json').read_text());receipt={'status':'pending','plan_sha256':sha(OUT/'plan.json'),'start_resource':resource_snapshot(),'source_before':{p:sha(ROOT/p) for p in plan['source_files']},'cache_bytes_before':cache_size(),'command':plan['command'],'contention':plan['contention']};write('receipt.json',receipt)
initial=receipt['start_resource'];fail=[]
if initial['tmp_free_bytes']<512*MIB:fail.append('tmp-reserve')
if initial['overlay_free_bytes']<128*MIB:fail.append('overlay-reserve')
if initial['anon_shmem_kernel_bytes']+512*MIB>=15*1024**3:fail.append('projected-memory')
if initial['memory_events']['oom'] or initial['memory_events']['oom_kill']:fail.append('oom-history')
if receipt['source_before']!=plan['source_sha256']:fail.append('source-drift')
if sha(NODE)!=plan['node_sha256']:fail.append('node-drift')
if fail:
 receipt.update(status='blocked-before-launch',failure=fail);write('receipt.json',receipt);print(json.dumps(receipt));raise SystemExit(3)
env=dict(os.environ);env.update(PATH=str(NODE.parent)+os.pathsep+env.get('PATH',''),NODE_OPTIONS='--max-old-space-size=512',TMPDIR=str(OUT/'temp'));(OUT/'temp').mkdir(exist_ok=False)
version=subprocess.run([str(NODE),'--version'],env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,timeout=2).stdout.strip();receipt['node_version_actual']=version
if version!='v22.23.3':raise RuntimeError('wrong-node-version')
p=subprocess.Popen(plan['command'],cwd=ROOT/'apps/web',env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,start_new_session=True);receipt['pid']=p.pid;write('receipt.json',receipt)
sel=selectors.DefaultSelector();sel.register(p.stdout,selectors.EVENT_READ);next_watch=0.;reason=None;log_bytes=0;watch_count=0
with (OUT/'test.log').open('wb') as log,(OUT/'resource-watch.jsonl').open('w') as watch:
 while p.poll() is None or sel.get_map():
  now=time.monotonic();elapsed=now-START
  if elapsed>=EXEC and reason is None:reason='execution-deadline';terminate(p.pid)
  if elapsed>=EXEC+2 and p.poll() is None:
   try:os.killpg(p.pid,signal.SIGKILL)
   except ProcessLookupError:pass
  if elapsed>=CAP-5:reason=reason or 'cleanup-reserve';break
  if now>=next_watch:
   s=resource_snapshot();s['cache_bytes']=cache_size();watch.write(json.dumps(s)+'\n');watch.flush();watch_count+=1;next_watch=now+.5
   if s['tmp_free_bytes']<512*MIB or s['overlay_free_bytes']<128*MIB or s['anon_shmem_kernel_bytes']>=15*1024**3 or s['memory_events']['oom'] or s['memory_events']['oom_kill'] or s['cache_bytes']-receipt['cache_bytes_before']>16*MIB:
    reason=reason or 'resource-guard';terminate(p.pid)
  for key,_ in sel.select(.05):
   chunk=os.read(key.fd,65536)
   if not chunk:sel.unregister(key.fileobj);continue
   if log_bytes+len(chunk)>8*MIB:reason=reason or 'log-cap';terminate(p.pid);continue
   log.write(chunk);log.flush();log_bytes+=len(chunk)
try:p.wait(timeout=max(.1,CAP-5-(time.monotonic()-START)))
except subprocess.TimeoutExpired:
 reason=reason or 'leader-cleanup-timeout';terminate(p.pid)
receipt['after_leader']=owned(p.pid)
cleanup_end=min(START+CAP-1,time.monotonic()+5)
while time.monotonic()<cleanup_end:
 for r in owned(p.pid):
  try:os.kill(r['pid'],signal.SIGKILL)
  except ProcessLookupError:pass
 try:
  while os.waitpid(-1,os.WNOHANG)[0]>0:pass
 except ChildProcessError:pass
 if not owned(p.pid):break
 time.sleep(.02)
receipt.update(exit_code=p.returncode,failure=reason,remaining_owned=owned(p.pid),source_after={x:sha(ROOT/x) for x in plan['source_files']},end_resource=resource_snapshot(),cache_bytes_after=cache_size(),resource_samples=watch_count,log_bytes=log_bytes)
receipt['source_unchanged']=receipt['source_before']==receipt['source_after'];receipt['cache_delta_bytes']=receipt['cache_bytes_after']-receipt['cache_bytes_before'];receipt['tmp_output_bytes']=sum(f.stat().st_size for f in OUT.rglob('*') if f.is_file());receipt['wall_before_receipt_s']=time.monotonic()-START
receipt['status']='passed' if p.returncode==0 and reason is None and not receipt['remaining_owned'] and receipt['source_unchanged'] and receipt['wall_before_receipt_s']<CAP and receipt['tmp_output_bytes']<=16*MIB else 'failed';write('receipt.json',receipt)
terminal={'status':receipt['status'],'post_write_wall_s':time.monotonic()-START,'whole_cap_s':CAP,'remaining_owned':owned(p.pid),'receipt_sha256':sha(OUT/'receipt.json')};write('terminal.json',terminal);print(json.dumps(terminal));print((OUT/'test.log').read_text()[-10000:])
