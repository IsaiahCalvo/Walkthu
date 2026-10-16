import hashlib,importlib.util,json,os,signal,time,uuid
from pathlib import Path
ROOT=Path('/workspace/scratch/indoor-basalt-session');MOBILE=ROOT/'apps/mobile';OUT=Path('/tmp/walkthu-basalt-session-checks')/str(uuid.uuid4());OUT.mkdir(parents=True);start=time.monotonic()
HELPER=Path('/workspace/scratch/indoor-runtime/experiments/basalt-incremental-support/execution.py');SHA='e0959936ad8d0004f1d914f3afcc53ab77a47c16dba4af550b8391f5df256855'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
files=[MOBILE/'src/features/capture'/p for p in ['BasaltIndoorSession.tsx','BasaltIndoorSession.test.ts','IndoorCaptureSession.tsx']]
r={'state':'pending','source_commit':'b5c0a6f','sources':{str(p.relative_to(ROOT)):sha(p) for p in files},'commands':[],'execution_cap_s':120,'evidence_scope':'actual component/controller checks with authored native/Worker ports; real TypeScript/lint tools, no camera/Android/numerical estimator execution'}
def save():(OUT/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
def interrupt(s,f):raise InterruptedError('signal '+str(s))
signal.signal(signal.SIGTERM,interrupt);signal.signal(signal.SIGINT,interrupt);save();budget=None
try:
 if sha(HELPER)!=SHA:raise RuntimeError('helper identity changed')
 spec=importlib.util.spec_from_file_location('approved_execution',HELPER);helper=importlib.util.module_from_spec(spec);spec.loader.exec_module(helper);helper.FILE_CAP=8*1024*1024;helper.TREE_CAP=64*1024*1024;helper.FREE_RESERVE=512*1024*1024
 budget=helper.Budget(OUT/'budget.json',120-(time.monotonic()-start))
 node='/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node';deps='/workspace/scratch/indoor-runtime/node_modules/'
 jobs=[('tests',[node,deps+'vitest/vitest.mjs','run','src/features/capture/BasaltIndoorSession.test.ts','src/features/capture/IndoorCaptureSession.metadata.test.ts','--maxWorkers=1'],40,MOBILE),('mobile-types',[node,deps+'typescript/bin/tsc','--noEmit','--incremental','false','-p',str(MOBILE/'tsconfig.json')],60,ROOT),('scoped-lint',[node,deps+'eslint/bin/eslint.js','--config',str(ROOT/'apps/web/eslint.config.mjs'),*[str(p) for p in files]],20,ROOT)]
 for label,argv,cap,cwd in jobs:
  if any(sha(ROOT/p)!=v for p,v in r['sources'].items()):raise RuntimeError('source changed')
  os.chdir(cwd);record=budget.run(argv,OUT/(label+'.log'),OUT,label,cap_s=cap);r['commands'].append(record);save()
  if record['status']!='finished':raise RuntimeError(label+' failed')
 r['state']='complete'
except BaseException as error:r.update(state='failed',error_type=type(error).__name__,error=str(error))
finally:
 signal.signal(signal.SIGTERM,signal.SIG_IGN);signal.signal(signal.SIGINT,signal.SIG_IGN)
 if budget is not None:
  try:budget.close(r['state'])
  except BaseException as error:r.update(state='failed',cleanup_error=str(error))
  r['all_commands']=budget.attempt['commands'];r['no_child_running']=budget.attempt['no_child_running'];r['budget_sha256']=sha(OUT/'budget.json')
 else:r['no_child_running']=True
 r['sources_after_unchanged']=all(sha(ROOT/p)==v for p,v in r['sources'].items());r['elapsed_s']=time.monotonic()-start
 r['passed']=r['state']=='complete' and r['no_child_running'] is True and r['sources_after_unchanged'] and r['elapsed_s']<=120;save()
 print(json.dumps({'receipt':str(OUT/'receipt.json'),'passed':r['passed']}))
raise SystemExit(0 if r['passed'] else 1)
