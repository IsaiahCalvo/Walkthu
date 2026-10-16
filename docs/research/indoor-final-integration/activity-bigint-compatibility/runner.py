import hashlib,json,os,pathlib,signal,subprocess,time
root=pathlib.Path('/workspace/scratch/indoor-runtime')
out=root/'docs/research/indoor-final-integration/activity-bigint-compatibility'
paths=['packages/shared/src/indoor/activity-time-bin.ts','packages/shared/src/indoor/activity-time-bin.test.ts','packages/shared/src/index.ts','apps/web/tsconfig.json','packages/shared/tsconfig.json','package.json','package-lock.json']
def hashes():return {p:hashlib.sha256((root/p).read_bytes()).hexdigest() for p in paths}
started=time.monotonic();before=hashes();receipt={'scope':'BigInt constructor syntax compatibility in actual shared tests and web consumer types; no device or accuracy qualification','source_before':before,'execution_cap_s':120,'commands':[]}
commands=[('shared-tests',['npm','run','test','-w','@walkthrough/shared','--','src/indoor/activity-time-bin.test.ts']),('shared-types',['npm','run','typecheck','-w','@walkthrough/shared']),('web-types',['npm','run','typecheck','-w','@walkthrough/web'])]
for label,argv in commands:
 remaining=120-(time.monotonic()-started)
 if remaining<=0:receipt['commands'].append({'label':label,'state':'not-executed'});break
 t=time.monotonic();log=out/(label+'.log');timed=False
 with log.open('wb') as stream:
  proc=subprocess.Popen(argv,cwd=root,stdout=stream,stderr=subprocess.STDOUT,start_new_session=True)
  try:code=proc.wait(timeout=remaining)
  except subprocess.TimeoutExpired:
   timed=True;os.killpg(proc.pid,signal.SIGTERM)
   try:code=proc.wait(timeout=3)
   except subprocess.TimeoutExpired:os.killpg(proc.pid,signal.SIGKILL);code=proc.wait(timeout=2)
 try:os.killpg(proc.pid,0);absent=False
 except ProcessLookupError:absent=True
 receipt['commands'].append({'label':label,'argv':argv,'exit_code':code,'timed_out':timed,'elapsed_s':time.monotonic()-t,'process_group_absent':absent,'log_sha256':hashlib.sha256(log.read_bytes()).hexdigest()})
 if code or not absent:break
receipt['source_after']=hashes();receipt['source_unchanged']=before==receipt['source_after'];receipt['elapsed_s']=time.monotonic()-started
receipt['passed']=len(receipt['commands'])==len(commands) and receipt['source_unchanged'] and all(c.get('exit_code')==0 and c.get('process_group_absent') for c in receipt['commands']) and receipt['elapsed_s']<=125
(out/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt));raise SystemExit(0 if receipt['passed'] else 1)
