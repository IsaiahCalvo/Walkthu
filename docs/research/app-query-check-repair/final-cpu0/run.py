import time
started=time.monotonic()
import hashlib,json,os,pathlib,signal,subprocess,uuid
os.sched_setaffinity(0,{0})
root=pathlib.Path('/workspace/scratch/indoor-app-query-checks');out=pathlib.Path('/workspace/scratch/app-query-focused-external')/str(uuid.uuid4());out.mkdir(parents=True)
node='/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node';limit=240;deadline=started+limit;groups=[]
paths=['apps/web/src/components/dev/indoor-page-links/indoor-page-links.test.tsx','apps/web/src/components/viewer/pdf-imported-annotation-overlay.test.tsx','apps/web/src/components/viewer/viewer-toolbar-layout.test.tsx']
sha=lambda p:hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
source={p:sha(root/p) for p in paths}
r={'schema':'app-query-focused-results/v1','state':'running','source_commit':subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip(),'base_commit':'3d2f29e4578ae0d00e3cf0e3cc225af9ee0472da','whole_cap_s':limit,'affinity':[0],'contention':'Root assigned CPU0 exclusively after the preceding APK attempt terminated. Other jobs: full application CPU1, Activity lint/types CPU2, Dense observer build CPU3. Shared host memory remains contended; not quiet-host or product-performance evidence.','node':{'path':node,'sha256':sha(node),'version':subprocess.check_output([node,'--version'],text=True).strip()},'source_before':source,'commands':[],'tests_timeout_changed':False,'product_source_changed':False}
base=pathlib.Path('/workspace/scratch/indoor-runtime/docs/research/indoor-final-integration/native-integrated-gate-v4.log')
lines=base.read_text().splitlines();r['full_v4_observation']={'terminal_at_observation':False,'log_path':str(base),'observed_lines':[line for line in lines if 'indoor-page-links.test.tsx' in line or 'pdf-imported-annotation-overlay.test.tsx' in line or '5628ms' in line or '5542ms' in line or 'viewer-toolbar-layout.test.tsx' in line or '12885ms' in line]}
def save():
 tmp=out/'receipt.tmp';tmp.write_text(json.dumps(r,indent=2)+'\n');os.replace(tmp,out/'receipt.json')
def members(g):
 found=[]
 for p in pathlib.Path('/proc').iterdir():
  if p.name.isdigit():
   try:
    s=(p/'stat').read_text().rsplit(')',1)[1].split()
    if int(s[2])==g:found.append({'pid':int(p.name),'state':s[0]})
   except (OSError,ValueError,IndexError):pass
 return found
def setup():os.setsid();os.sched_setaffinity(0,{0})
def run(name,argv,cap):
 t=time.monotonic();entry={'name':name,'argv':argv,'cwd':str(root/'apps/web'),'cap_s':min(cap,deadline-t-8),'state':'started'};r['commands'].append(entry);save()
 log=out/(name+'.log')
 with log.open('wb') as sink:
  p=subprocess.Popen(argv,cwd=root/'apps/web',stdin=subprocess.DEVNULL,stdout=sink,stderr=subprocess.STDOUT,preexec_fn=setup);groups.append(p.pid);entry['pgid']=p.pid;save()
  try:code=p.wait(timeout=entry['cap_s']);entry['timed_out']=False
  except subprocess.TimeoutExpired:
   entry['timed_out']=True;os.killpg(p.pid,signal.SIGTERM)
   try:code=p.wait(timeout=2)
   except subprocess.TimeoutExpired:os.killpg(p.pid,signal.SIGKILL);code=p.wait(timeout=2)
 entry.update(state='terminal',exit_code=code,wall_s=time.monotonic()-t,log_sha256=sha(log),group_after=members(p.pid));save();print(json.dumps(entry),flush=True)
try:
 save()
 run('focused-tests',[node,str(root/'node_modules/vitest/vitest.mjs'),'run','src/components/dev/indoor-page-links/indoor-page-links.test.tsx','src/components/viewer/pdf-imported-annotation-overlay.test.tsx','src/components/viewer/viewer-toolbar-layout.test.tsx','--maxWorkers=1','--reporter=verbose'],160)
 run('scoped-lint',[node,str(root/'node_modules/eslint/bin/eslint.js'),'src/components/dev/indoor-page-links/indoor-page-links.test.tsx','src/components/viewer/pdf-imported-annotation-overlay.test.tsx','src/components/viewer/viewer-toolbar-layout.test.tsx'],60)
except BaseException as e:r.update(error_class=type(e).__name__,error=str(e))
finally:
 r['original_owned_groups']={str(g):members(g) for g in groups}
 for g in groups:
  if members(g):
   try:os.killpg(g,signal.SIGKILL)
   except ProcessLookupError:pass
 r['final_owned_groups']={str(g):members(g) for g in groups};r['source_after']={p:sha(root/p) for p in paths};r['source_unchanged']=r['source_before']==r['source_after'];r['whole_wall_s']=time.monotonic()-started;r['within_cap']=r['whole_wall_s']<=limit
 r['state']='passed' if not r.get('error') and len(r['commands'])==2 and all(c.get('exit_code')==0 and not c.get('timed_out') and not c.get('group_after') for c in r['commands']) and not any(r['final_owned_groups'].values()) and r['source_unchanged'] and r['within_cap'] else 'failed'
 save();print('FINAL '+json.dumps({'state':r['state'],'whole_wall_s':r['whole_wall_s'],'receipt':str(out/'receipt.json'),'sha256':sha(out/'receipt.json'),'final_owned_groups':r['final_owned_groups']}),flush=True)
