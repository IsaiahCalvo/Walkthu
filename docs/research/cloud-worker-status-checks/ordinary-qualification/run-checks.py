import hashlib,json,os,signal,subprocess,time,uuid
from pathlib import Path
root=Path('/workspace/scratch/indoor-cloud-worker-diagnostics');out=Path('/workspace/scratch/cloud-worker-diagnostics-external')/uuid.uuid4().hex;out.mkdir();t=time.monotonic()
names=['BasaltIndoorSession.tsx','BasaltIndoorSession.test.ts','IndoorCloudSelfTest.tsx','IndoorCloudSelfTest.test.ts','IndoorCaptureSession.tsx','indoor-capture-controller.ts','indoor-capture-controller.test.ts','cloud-worker-status.ts','cloud-worker-status.test.ts'];paths=['apps/mobile/src/features/capture/'+x for x in names]
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
r={'state':'pending','cpu':2,'whole_cap_s':240,'contention':'Concurrent frozen full verification CPU1; native and JS heavy attempts terminal; no latency or hardware qualification','source_sha256':{p:sha(root/p) for p in paths},'source_change':'None: committed 1d5e449 +26a530c; actual scoped lint and complete mobile type check','stages':[]}
def save():(out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
def members(g):
 result=[]
 for p in Path('/proc').iterdir():
  if not p.name.isdecimal():continue
  try:
   text=(p/'stat').read_text();f=text[text.rfind(')')+2:].split()
   if int(f[2])==g:result.append({'pid':int(p.name),'state':f[0]})
  except (OSError,ValueError,IndexError):pass
 return result
save();node='/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node';child=None
try:
 jobs=[('lint',[node,str(root/'node_modules/eslint/bin/eslint.js'),'--config','apps/web/eslint.config.mjs',*paths],root,110),('mobile-types',[node,str(root/'node_modules/typescript/bin/tsc'),'--noEmit','--incremental','false','-p',str(root/'apps/mobile/tsconfig.json')],root,120)]
 for label,cmd,cwd,cap in jobs:
  if any(sha(root/p)!=v for p,v in r['source_sha256'].items()):raise RuntimeError('source-changed')
  stage={'label':label,'argv':cmd,'cwd':str(cwd),'cap_s':cap,'state':'pending'};r['stages'].append(stage);save();s=time.monotonic()
  with (out/(label+'.log')).open('wb') as log:
   child=subprocess.Popen(['taskset','-c','2',*cmd],cwd=cwd,stdout=log,stderr=subprocess.STDOUT,start_new_session=True);stage['pid']=child.pid;save()
   try:child.wait(timeout=min(cap,max(.01,237-(time.monotonic()-t))))
   except subprocess.TimeoutExpired:stage['timed_out']=True
   finally:
    if child.poll() is None:
     os.killpg(child.pid,signal.SIGTERM)
     try:child.wait(timeout=1)
     except subprocess.TimeoutExpired:os.killpg(child.pid,signal.SIGKILL);child.wait(timeout=1)
    if members(child.pid):
     try:os.killpg(child.pid,signal.SIGKILL)
     except ProcessLookupError:pass
    stage.update(exit_code=child.returncode,wall_s=time.monotonic()-s,final_owned_group=members(child.pid),log_sha256=sha(out/(label+'.log')))
    stage['state']='passed' if stage['exit_code']==0 and not stage.get('timed_out') and not stage['final_owned_group'] else 'failed';save()
 r['state']='passed' if all(s['state']=='passed' for s in r['stages']) else 'failed'
except BaseException as e:r.update(state='failed',error=type(e).__name__+':'+str(e))
finally:
 r.update(inputs_unchanged=all(sha(root/p)==v for p,v in r['source_sha256'].items()),whole_wall_s=time.monotonic()-t)
 r['cumulative_check_wall_s']=233.68245456399745+r['whole_wall_s'];save();print(json.dumps({'receipt':str(out/'receipt.json'),**r}))
raise SystemExit(0 if r['state']=='passed' and r['inputs_unchanged'] and r['whole_wall_s']<=240 else 1)
