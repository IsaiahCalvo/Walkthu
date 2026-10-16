import json,pathlib,subprocess,sys,time
root=pathlib.Path('/workspace/scratch/indoor-annotation-fixture'); out=pathlib.Path(__file__).parent
plan=json.loads((out/'plan.json').read_text()); start=time.monotonic(); results=[]
for label,argv in plan['phase_commands']:
 item={'phase':label,'command':argv,'status':'started','started_s':time.monotonic()-start};results.append(item);(out/'sequence.json').write_text(json.dumps(results,indent=2)+'\n')
 print('PHASE_START '+label,flush=True)
 try:
  p=subprocess.Popen(argv,cwd=root/'apps/web');item['pid']=p.pid;(out/'sequence.json').write_text(json.dumps(results,indent=2)+'\n');item['exit_code']=p.wait();item['status']='passed' if item['exit_code']==0 else 'failed'
 except Exception as error:item.update(status='failed',error=type(error).__name__)
 item['finished_s']=time.monotonic()-start;(out/'sequence.json').write_text(json.dumps(results,indent=2)+'\n');print('PHASE_TERMINAL '+json.dumps(item),flush=True)
raise SystemExit(0 if all(x['status']=='passed' for x in results) else 1)
