#!/usr/bin/env python3
"""Three tiny actual-process orchestration controls; no JS/model/native execution."""
import hashlib,json,pathlib,subprocess,sys,tempfile
HERE=pathlib.Path(__file__).resolve().parent

def pin(p):return {'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
def main():
 with tempfile.TemporaryDirectory(prefix='native-basalt-closure-controls-',dir='/workspace/scratch/native-basalt-current-app-closure-external')as tmp:
  root=pathlib.Path(tmp);reports=[]
  for name,program,cap in [case for case in [('normal-failure', 'raise SystemExit(3)',5),('timeout', 'import time;time.sleep(5)',.1),('source-fatal',None,5)]if case[0]in ('timeout','source-fatal')]:
   fixture=root/(name+'.txt');fixture.write_text('authored-source-pin')
   if program is None:program='from pathlib import Path;Path('+repr(str(fixture))+').write_text("mutated-authored-fixture");raise SystemExit(3)'
   plan={'schema':'authored-independent-closure-supervisor-control/v1','module_root':str(HERE.parent),'cpu':2,'whole_cap_s':45,'work_cap_s':40,'owned_rss_bytes':134217728,'physical_estimate_bytes':134217728,'inputs':{str(p):pin(p)for p in [HERE/'completion-run.py',HERE/'verification.py',pathlib.Path(sys.executable),fixture]},'commands':[{'label':'authored-failure','cap_s':cap,'argv':[sys.executable,'-B','-c',program]},{'label':'independent-next','cap_s':5,'argv':[sys.executable,'-B','-c','print("authored-independent-next")']} ]}
   data=(json.dumps(plan,sort_keys=True,indent=2)+'\n').encode();path=root/(name+'.json');path.write_bytes(data)
   r=subprocess.run([sys.executable,'-B',str(HERE/'completion-run.py'),'--plan',str(path),'--expected-plan-sha256',hashlib.sha256(data).hexdigest(),'--minor-reserve-bytes','3221225472'],capture_output=True,text=True,timeout=50)
   if r.returncode!=1:raise RuntimeError(name+'-must-remain-overall-failed')
   terminal=json.loads(r.stdout.strip().splitlines()[-1]);receipt=json.loads(pathlib.Path(terminal['receipt']).read_text())
   if receipt['status']!='failed'or receipt['remaining_owned']or not all(receipt['group_absence'].values()):raise RuntimeError(name+'-lifecycle')
   phases=receipt['phases']
   if name=='source-fatal':
    if len(phases)!=1 or 'input-guard:'not in receipt.get('error','')or receipt.get('source_final_held')is True:raise RuntimeError('source-fatal-must-abort-independent-next')
   else:
    if len(phases)!=2 or phases[1]['status']!='passed'or not phases[0].get('group_absent_after_exit')or not phases[0].get('source_held_before_independent_continuation')or not receipt.get('source_final_held'):raise RuntimeError(name+'-continuation-proof')
    if name=='normal-failure'and phases[0]['exit_code']!=3:raise RuntimeError('actual-nonzero-exit')
    if name=='timeout'and(phases[0].get('child_cap_exceeded')is not True or phases[0]['exit_code']!=-15):raise RuntimeError('actual-timeout-termination')
   reports.append({'control':name,'status':'passed','actual_supervisor_exit':r.returncode,'phases':len(phases),'actual_exit_codes':[p.get('exit_code')for p in phases],'source_final_held':receipt.get('source_final_held',False),'remaining_owned':receipt['remaining_owned'],'group_absence':receipt['group_absence'],'receipt':terminal['receipt'],'receipt_sha256':pin(pathlib.Path(terminal['receipt']))['sha256']})
  print(json.dumps({'schema':'native-basalt-independent-closure-supervisor-controls/v1','status':'passed','controls':reports,'count':len(reports),'native_or_js_execution':False,'case_selection':'literal timeout/source-fatal only; original normal-failure case not reexecuted'}),flush=True)
if __name__=='__main__':main()
