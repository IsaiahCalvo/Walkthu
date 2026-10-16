from pathlib import Path
import subprocess,time,os,signal,json,hashlib
root=Path('/workspace/scratch/indoor-native-cloud-selftest');out=Path('/tmp/walkthu-cloud-selftest-ack-checks');start=time.monotonic();cap=130
node='/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node'
paths=['apps/mobile/src/features/capture/IndoorCaptureSession.tsx','apps/mobile/src/features/capture/IndoorCloudSelfTest.tsx','apps/mobile/src/features/capture/IndoorCloudSelfTest.test.ts']
def hashes():return {p:hashlib.sha256((root/p).read_bytes()).hexdigest() for p in paths}
commands=[('tests',root/'apps/mobile',[node,'../../node_modules/vitest/vitest.mjs','run','src/features/capture/IndoorCloudSelfTest.test.ts','--maxWorkers=1','--reporter=verbose']),('lint',root,[node,'node_modules/eslint/bin/eslint.js','--config','apps/web/eslint.config.mjs',*paths])]
r={'state':'pending','cap_s':cap,'cpu_affinity':[0],'source_before':hashes(),'entry_config_sha256':{p:hashlib.sha256((root/p).read_bytes()).hexdigest() for p in ['apps/mobile/index.js','apps/mobile/app.config.ts']},'stages':[]}
(out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
for name,cwd,argv in commands:
 remain=cap-(time.monotonic()-start)
 if remain<=2:break
 entry={'name':name,'cwd':str(cwd),'argv':['taskset','-c','0',*argv]};r['stages'].append(entry);t=time.monotonic()
 with (out/(name+'.log')).open('wb') as log:
  p=subprocess.Popen(entry['argv'],cwd=cwd,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,env={**os.environ,'PATH':str(Path(node).parent)+':'+os.environ['PATH']})
  try:entry['exit_code']=p.wait(timeout=max(.1,remain-2))
  except subprocess.TimeoutExpired:
   entry['timeout']=True;os.killpg(p.pid,signal.SIGTERM)
   try:p.wait(timeout=1)
   except subprocess.TimeoutExpired:os.killpg(p.pid,signal.SIGKILL);p.wait()
   entry['exit_code']=p.returncode
 entry['elapsed_s']=time.monotonic()-t;entry['log_sha256']=hashlib.sha256((out/(name+'.log')).read_bytes()).hexdigest();r['elapsed_s']=time.monotonic()-start
 (out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
 if entry['exit_code']!=0:break
r['source_after']=hashes();r['source_unchanged']=r['source_before']==r['source_after'];r['elapsed_s']=time.monotonic()-start;r['state']='passed' if len(r['stages'])==2 and all(s['exit_code']==0 for s in r['stages']) and r['source_unchanged'] and r['elapsed_s']<=cap else 'failed';(out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n');print(json.dumps(r,indent=2))
