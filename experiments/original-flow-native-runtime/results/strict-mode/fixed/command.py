import hashlib,json,os,signal,subprocess,time,uuid
from pathlib import Path
root=Path('/workspace/scratch/indoor-original-flow-mount');out=Path('/workspace/scratch/original-flow-mount-checks-external')/uuid.uuid4().hex;out.mkdir(parents=True);t=time.monotonic()
paths=['apps/mobile/src/features/capture/capture-processing-cap.ts', 'apps/mobile/src/features/capture/capture-processing-cap.test.ts', 'apps/mobile/src/features/capture/indoor-capture-controller.ts', 'apps/mobile/src/features/capture/original-flow-native-source.ts', 'apps/mobile/src/features/capture/original-flow-viewer-source.ts', 'apps/mobile/src/features/capture/original-flow-viewer-source.test.ts', 'apps/mobile/src/features/capture/OriginalFlowIndoorSession.tsx', 'apps/mobile/src/features/capture/OriginalFlowIndoorSession.test.ts', 'apps/mobile/src/features/capture/NativeTrackingProvider.tsx', 'apps/mobile/src/features/capture/NativeTrackingProvider.test.ts', 'apps/mobile/src/features/capture/IndoorCloudSelfTest.tsx', 'apps/mobile/src/features/capture/IndoorCloudSelfTest.test.ts', 'apps/mobile/src/features/capture/original-flow-worker-status.ts', 'apps/mobile/src/features/capture/original-flow-worker-status.test.ts', 'apps/mobile/src/features/capture/original-flow-asset-capability.ts', 'experiments/original-flow-native-runtime/pins.d.mts', 'experiments/original-flow-native-runtime/controller.mjs', 'experiments/original-flow-native-runtime/controller.d.mts', 'experiments/basalt-frontend-pipeline/native-worker-host/OfflineOriginalFlowNativeHost.tsx', 'apps/mobile/modules/walkthu-vio-assets/original-flow.ts']
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
r={'state':'pending','cpu':2,'whole_cap_s':180,'contention':'Other ordinary/native/public work may share host; no performance claim. Authored source/ABI port controls only, no numerical or hardware proof.','source_sha256':{p:sha(root/p) for p in paths},'source_change':'Explicit experimental originalFlow mount, versioned512cap/default80, selector and receipt-only viewer emitter','stages':[]}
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
 jobs=[('component-controls',[node,str(root/'node_modules/vitest/vitest.mjs'),'run','src/features/capture/OriginalFlowIndoorSession.test.ts','--maxWorkers=1'],root/'apps/mobile',55),('mobile-types',[node,str(root/'node_modules/typescript/bin/tsc'),'--noEmit','--incremental','false','-p','apps/mobile/tsconfig.json'],root,100),('lint',[node,str(root/'node_modules/eslint/bin/eslint.js'),'--config','apps/web/eslint.config.mjs','apps/mobile/src/features/capture/OriginalFlowIndoorSession.tsx','apps/mobile/src/features/capture/OriginalFlowIndoorSession.test.ts'],root,55)]
 for label,cmd,cwd,cap in jobs:
  if any(sha(root/p)!=v for p,v in r['source_sha256'].items()):raise RuntimeError('source-changed')
  stage={'label':label,'argv':cmd,'cwd':str(cwd),'cap_s':cap,'state':'pending'};r['stages'].append(stage);save();s=time.monotonic()
  with (out/(label+'.log')).open('wb') as log:
   child=subprocess.Popen(['taskset','-c','2',*cmd],cwd=cwd,stdout=log,stderr=subprocess.STDOUT,start_new_session=True);stage['pid']=child.pid;save()
   try:child.wait(timeout=min(cap,max(.01,177-(time.monotonic()-t))))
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
 save();print(json.dumps({'receipt':str(out/'receipt.json'),**r}))
raise SystemExit(0 if r['state']=='passed' and r['inputs_unchanged'] and r['whole_wall_s']<=180 else 1)
