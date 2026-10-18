"""Authored filesystem controls; execute only after parent's post-gate GO.

Extracts the ACTUAL helper functions by AST, replacing ONLY the global fixture
root/allowed-original roots/context. Never executes full CLI or production
paths. Passing is function evidence, not full retirement CLI integration.
"""
import argparse,ast,hashlib,json,os,resource,stat,time
from pathlib import Path
START=time.monotonic()
q=argparse.ArgumentParser();q.add_argument('--output',type=Path,required=True);q.add_argument('--helper',choices=['retire-duplicate-inputs.py','retire-duplicate-inputs-v2.py'],default='retire-duplicate-inputs.py');a=q.parse_args();out=a.output
assert out.is_absolute()and str(out).startswith('/tmp/walkthu-retirement-controls-')and not out.exists();out.mkdir(mode=0o700)
helper=Path(__file__).with_name(a.helper);raw=helper.read_bytes();tree=ast.parse(raw)
names={'identity','stable_stat','protected','parent_fd','checked_body','close_body','row_check','decide_row','terminal_evidence_ok','assert_output_capacity','unlink_validated'}
if a.helper.endswith('-v2.py'):names.add('exact_recovery_evidence_ok')
nodes=[node for node in tree.body if isinstance(node,ast.FunctionDef)and node.name in names];assert len(nodes)==len(names)
module=ast.fix_missing_locations(ast.Module(body=nodes,type_ignores=[]));scope={'os':os,'stat':stat,'Path':Path,'hashlib':hashlib,'json':json,'M':1024**2}
exec(compile(module,str(helper),'exec'),scope)
results=[]
def setup(label,relative='body.js'):
 case=out/label;sourceRoot=case/'original';targetRoot=case/'copy';sourceRoot.mkdir(parents=True);targetRoot.mkdir();source=sourceRoot/relative;target=targetRoot/relative;source.parent.mkdir(parents=True,exist_ok=True);target.parent.mkdir(parents=True,exist_ok=True);source.write_bytes(b'authored immutable input\n');target.write_bytes(source.read_bytes())
 scope.update(root=targetRoot,ALLOWED_ORIGINAL_ROOTS=(sourceRoot,),p={'root':{'identity':scope['identity'](os.lstat(targetRoot))}})
 row={'source':str(source),'target':str(target),'sha256':hashlib.sha256(source.read_bytes()).hexdigest(),'bytes':source.stat().st_size,'sourceBeforeAfter':scope['identity'](source.stat()),'stat':scope['identity'](target.stat())}
 return source,target,row,case
def record(name,assertion):
 assert assertion,name;results.append({'name':name,'passed':True});assert time.monotonic()-START<25
source,target,row,case=setup('eligible')
record('eligible actual decide_row',scope['decide_row'](row)=='eligible')
with(case/'journal.jsonl').open('x')as journal:record('actual unlink_validated target-only',scope['unlink_validated'](row,journal)is True)
record('original retained after target unlink',source.read_bytes()==b'authored immutable input\n'and not target.exists())
for label,mutation in [('changed-original',lambda s,t:s.write_bytes(b'changed immutable input!\n')),('missing-original',lambda s,t:s.unlink())]:
 source,target,row,case=setup(label);mutation(source,target);record(label+' skips target',scope['decide_row'](row).startswith('skip:')and target.exists())
for label,which in [('source-symlink','source'),('target-symlink','target')]:
 source,target,row,case=setup(label);path=source if which=='source'else target;backup=path.with_name('backing.js');path.rename(backup);path.symlink_to(backup);record(label+' rejects',scope['decide_row'](row).startswith('skip:')and target.exists())
for label,which in [('source-parent-symlink','source'),('target-parent-symlink','target')]:
 source,target,row,case=setup(label,'parent/body.js');parent=(source if which=='source'else target).parent;backup=parent.with_name('actual-parent');parent.rename(backup);parent.symlink_to(backup,target_is_directory=True);record(label+' rejects',scope['decide_row'](row).startswith('skip:')and target.exists())
source,target,row,case=setup('target-inode-replaced');target.rename(case/'retained-old-copy.js');target.write_bytes(source.read_bytes());record('replaced target inode rejects',scope['decide_row'](row).startswith('skip:')and target.exists())
for label,relative in [('next','.next/output.js'),('shared-dist','packages/shared/dist/output.js'),('cache','.cache/output.js'),('tsbuildinfo','web.tsbuildinfo')]:
 source,target,row,case=setup('protected-'+label,relative)
 with(case/'journal.jsonl').open('x')as journal:result=scope['unlink_validated'](row,journal)
 record('protected '+label+' remains',scope['decide_row'](row)=='protected'and result is False and target.exists())
source,target,row,case=setup('capacity-refusal');refused=False
try:scope['assert_output_capacity'](128*1024**2,0,0)
except AssertionError:refused=True
record('complete journal refusal before any unlink',refused and target.read_bytes()==source.read_bytes())
terminal={'actualToolExit':0,'wholeBashSeconds':1,'ownerEpochsAbsent':True,'ownerGroupsAbsent':True};gate={'status':'passed','source_pre_post_held':True,'actual_exit':0,'core_receipt':{'full_verification':True,'passed':True},'remaining_owned':{},'known_pid_absence':{'1':True},'known_group_absence':{'1':True}};prep={'status':'passed'}
record('authored passed terminal predicate',scope['terminal_evidence_ok'](terminal,gate,prep))
record('running gate refuses',not scope['terminal_evidence_ok'](terminal,dict(gate,status='running'),prep))
record('unknown outer evidence refuses',not scope['terminal_evidence_ok']({},gate,prep))
record('unknown owner evidence refuses',not scope['terminal_evidence_ok'](terminal,dict(gate,known_pid_absence={}),prep))
if a.helper.endswith('-v2.py'):
 policy=scope['exact_recovery_evidence_ok'];plan={'gateReceipt':{'sha256':'5081b12aef52076b13406dc630c6815b7c3b153b7fee265035380ef6fd061119'},'coreReceipt':{'sha256':'09684853d10a4800061049828ff6284693a9a7b7bf7c219a5da58bf8e6aefbb3'},'wholeTerminal':{'sha256':'8b37693f61495e3b6635871fb16f30469496cce5eb76599ecee51362c4651d3e'},'root':{'fixtureOnly':True},'freshAuditPlan':{'sha256':'authored-plan'},'freshAudit':{'sha256':'authored-receipt'}}
 old_terminal=dict(terminal,actualToolExit=1,wholeBashSeconds=1577.24);old_gate=dict(gate,status='failed',failure="postcheck: AssertionError('outer postcheck30s')",postcheck_elapsed_s=51.201618115999736,interruptions=[])
 audit={'schema':'walkthu-duplicate-input-fresh-audit-result/v2','status':'passed','failure':None,'sourcePrePostHeldNow':True,'historicalWholeWrapperStatus':'failed','historicalWrapperSha256':plan['gateReceipt']['sha256'],'applicationCoreStatus':'passed','sourceBodies':13370,'installedBodies':64826,'aliases':82,'root':plan['root'],'planSha256':'authored-plan'};audit_terminal=dict(terminal,auditReceiptSha256='authored-receipt',chain=[{'authored':True}])
 record('v2 exact authored policy candidate',policy(old_terminal,old_gate,prep,audit,audit_terminal,plan))
 record('v2 unrelated failure refuses',not policy(old_terminal,dict(old_gate,failure='different failure'),prep,audit,audit_terminal,plan))
 record('v2 failed fresh audit refuses',not policy(old_terminal,old_gate,prep,dict(audit,status='failed'),audit_terminal,plan))
 record('v2 unknown fresh terminal refuses',not policy(old_terminal,old_gate,prep,audit,{},plan))
 record('v2 missing source guard refuses',not policy(old_terminal,dict(old_gate,source_pre_post_held=False),prep,audit,audit_terminal,plan))
 record('v2 different historical bytes refuse',not policy(old_terminal,old_gate,prep,audit,audit_terminal,dict(plan,gateReceipt={'sha256':'other'})))
receipt={'schema':'walkthu-input-retirement-function-controls/v1','status':'passed','actualFunctionSourceSha256':hashlib.sha256(raw).hexdigest(),'extractedFunctions':sorted(names),'controls':results,'elapsedSeconds':time.monotonic()-START,'pythonPeakRssBytes':resource.getrusage(resource.RUSAGE_SELF).ru_maxrss*1024,'limits':['Actual AST-extracted helper functions on tiny authored local files, with fixture root/allowed-original roots injected. No production input, live gate or terminal receipt was mutated.','Full CLI policy, manifest-scale disposal, resource sampling and terminal owner epoch scanning were NOT executed by these controls.','Authored fixtures and journals retained; no recursive cleanup.']}
(out/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt));assert receipt['elapsedSeconds']<30 and receipt['pythonPeakRssBytes']<512*1024**2
