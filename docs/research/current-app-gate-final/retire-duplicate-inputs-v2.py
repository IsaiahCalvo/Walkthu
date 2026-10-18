"""SOURCE-ONLY: distinct v2 exact-attempt recovery disposal policy.

Only exact manifest regular-file targets are candidates. No directory removal,
glob discovery, dependency installation or worktree deregistration is possible.
"""
import time
START = time.monotonic()
import argparse, hashlib, json, os, resource, signal, stat
from pathlib import Path

G=1024**3; M=1024**2
q=argparse.ArgumentParser();q.add_argument('--plan',type=Path,required=True);q.add_argument('--sha256',required=True);a=q.parse_args()
raw=a.plan.read_bytes();assert hashlib.sha256(raw).hexdigest()==a.sha256
p=json.loads(raw);assert p['schema']=='walkthu-duplicate-input-retirement/v2' and p['release']is True
assert hashlib.sha256(Path(__file__).read_bytes()).hexdigest()==p['tools']['runner']['sha256'] and str(Path(__file__).resolve())==p['tools']['runner']['path']
assert p['bounds']=={'completeSeconds':240,'workSeconds':220,'ownBytes':512*M,'otherBytes':128*M,'insideBytes':G,'outputBytes':128*M}
root=Path(p['root']['path']);out=Path(p['output']);assert str(root)=='/dev/shm/walkthu-current-app-full-source-v1'
ALLOWED_ORIGINAL_ROOTS=(Path('/workspace/scratch/indoor-runtime'),Path('/tmp/walkthu-browser-gauge-actual-viewer'))
assert out.is_relative_to('/dev/shm') and not out.is_relative_to(root) and not out.exists()
def sha(path):
 with Path(path).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
def pin(row):assert sha(row['path'])==row['sha256'],row['path'];return json.loads(Path(row['path']).read_bytes())
def interrupted(sig,_):raise InterruptedError(str(sig))
signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGINT,interrupted)
def table():
 result={}
 for d in Path('/proc').glob('[0-9]*'):
  try:
   fields=(d/'stat').read_text().rsplit(') ',1)[1].split();result[int(d.name)]={'start':fields[19],'group':int(fields[2])}
  except FileNotFoundError:pass
 return result
def absent():
 t=table()
 for row in p['epochs']:assert int(row['pid'])not in t or t[int(row['pid'])]['start']!=str(row['startTicks'])
 for group in p['groups']:assert all(v['group']!=int(group)for v in t.values())
def identity(s):return{'st_dev':s.st_dev,'st_ino':s.st_ino}
def stable_stat(s):return tuple(getattr(s,k)for k in ['st_dev','st_ino','st_mode','st_size','st_mtime_ns','st_ctime_ns','st_nlink'])
rootstat=os.lstat(root);assert stat.S_ISDIR(rootstat.st_mode)and identity(rootstat)==p['root']['identity']
samples=[];failure=None;removed=0;removedBytes=0;skipped=0;protectedCount=0;decisionCount=0;decisionSeal=None;sealSha=None;initial=None;final=None;predictedJournal=0
def observe(stage):
 mem=dict(x.split()for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());ev=dict(x.split()for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
 r={'elapsedSeconds':time.monotonic()-START,'stage':stage,'conservative':sum(int(mem[k])for k in ['anon','shmem','kernel']),'memoryCurrent':int(Path('/sys/fs/cgroup/memory.current').read_text()),'memoryStat':{k:int(mem[k])for k in ['anon','shmem','kernel','file','file_dirty','file_writeback']},'pythonPeakRss':resource.getrusage(resource.RUSAGE_SELF).ru_maxrss*1024,'oom':{k:int(ev[k])for k in ['oom','oom_kill','oom_group_kill']},'free':{str(d):os.statvfs(d).f_bavail*os.statvfs(d).f_frsize for d in ['/tmp','/workspace','/dev/shm']}}
 samples.append(r);assert r['conservative']+128*M+G<15*G and r['pythonPeakRss']<512*M and not any(r['oom'].values())
 assert r['free']['/tmp']>=512*M and r['free']['/workspace']>=128*M and r['free']['/dev/shm']>=512*M
 assert time.monotonic()-START<220 and len(samples)<4000
 assert identity(os.lstat(root))==p['root']['identity']
 if out.exists():assert sum((out/name).stat().st_size for name in ['decisions.jsonl','decision-seal.json','unlinks.jsonl','receipt.json']if(out/name).exists())<128*M
 return r
def protected(relative):
 parts=relative.parts
 # All aliases/nonregular bodies are separately rejected. Conservative cache
 # name exclusion can retain real package inputs; it never broadens disposal.
 return '.git'in parts or '.next'in parts or '__pycache__'in parts or any('cache'in x.lower()for x in parts)or any(x in {'.vite','.vite-temp','.turbo','.parcel-cache','generated'}for x in parts)or relative.as_posix().startswith('packages/shared/dist/')or str(relative).endswith(('.tsbuildinfo','.log','.claim'))
def parent_fd(path):
 # O_NOFOLLOW for EVERY component, including original-body ancestors. Root is
 # separately identity-held; never resolve a symlink into another directory.
 path=Path(path);assert path.is_absolute()and '..'not in path.parts
 fd=os.open('/',os.O_RDONLY|os.O_DIRECTORY)
 try:
  for part in path.parts[1:-1]:
   nextfd=os.open(part,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=fd);os.close(fd);fd=nextfd
  return fd,path.name
 except BaseException:os.close(fd);raise
def checked_body(path,expected,expected_identity):
 parent,name=parent_fd(path);fd=None
 try:
  fd=os.open(name,os.O_RDONLY|os.O_NOFOLLOW,dir_fd=parent);s=os.fstat(fd)
  assert stat.S_ISREG(s.st_mode)and identity(s)==expected_identity and s.st_size==expected['bytes']
  with os.fdopen(os.dup(fd),'rb')as stream:body=hashlib.file_digest(stream,'sha256').hexdigest()
  assert body==expected['sha256']and stable_stat(os.fstat(fd))==stable_stat(s)
  assert identity(os.stat(name,dir_fd=parent,follow_symlinks=False))==identity(s)
  return parent,name,fd,s
 except BaseException:
  if fd is not None:os.close(fd)
  os.close(parent);raise
def close_body(body):os.close(body[2]);os.close(body[0])
def row_check(row):
 target=Path(row['target']);source=Path(row['source']);relative=target.relative_to(root)
 assert any(source.is_relative_to(allowed)for allowed in ALLOWED_ORIGINAL_ROOTS)
 if protected(relative):return'protected',None
 expected_identity={k:row['stat'][k]for k in ['st_dev','st_ino']};original_identity={k:row['sourceBeforeAfter'][k]for k in ['st_dev','st_ino']}
 assert expected_identity!=original_identity
 original=checked_body(source,row,original_identity)
 try:copied=checked_body(target,row,expected_identity)
 except BaseException:close_body(original);raise
 return'eligible',(original,copied)
def write_json(path,value):
 with path.open('x')as stream:json.dump(value,stream,indent=2);stream.write('\n');stream.flush();os.fsync(stream.fileno())
def decide_row(row):
 try:
  decision,handles=row_check(row)
  if handles:
   for handle in handles:close_body(handle)
  return decision
 except (OSError,AssertionError,ValueError)as e:return'skip:'+type(e).__name__
def terminal_evidence_ok(terminal,gate,prep):
 return terminal.get('actualToolExit')==0 and isinstance(terminal.get('wholeBashSeconds'),(int,float))and terminal['wholeBashSeconds']>0 and terminal.get('ownerEpochsAbsent')is True and terminal.get('ownerGroupsAbsent')is True and gate.get('status')=='passed'and gate.get('source_pre_post_held')is True and gate.get('actual_exit')==0 and gate.get('core_receipt',{}).get('full_verification')is True and gate.get('core_receipt',{}).get('passed')is True and not gate.get('remaining_owned',{'unknown':True})and bool(gate.get('known_pid_absence'))and all(gate['known_pid_absence'].values())and bool(gate.get('known_group_absence'))and all(gate['known_group_absence'].values())and prep.get('status')=='passed'
def exact_recovery_evidence_ok(terminal,gate,prep,audit,audit_terminal,plan):
 # No generic allow-failed switch. Pinned immutable historical bytes plus a
 # separate independently terminal fresh audit are mandatory for this v2 only.
 return plan['gateReceipt']['sha256']=='5081b12aef52076b13406dc630c6815b7c3b153b7fee265035380ef6fd061119'and plan['coreReceipt']['sha256']=='09684853d10a4800061049828ff6284693a9a7b7bf7c219a5da58bf8e6aefbb3'and plan['wholeTerminal']['sha256']=='8b37693f61495e3b6635871fb16f30469496cce5eb76599ecee51362c4651d3e'and terminal.get('actualToolExit')==1 and terminal.get('wholeBashSeconds')==1577.24 and terminal.get('ownerEpochsAbsent')is True and terminal.get('ownerGroupsAbsent')is True and gate.get('status')=='failed'and gate.get('failure')=="postcheck: AssertionError('outer postcheck30s')"and gate.get('postcheck_elapsed_s')==51.201618115999736 and gate.get('source_pre_post_held')is True and gate.get('actual_exit')==0 and gate.get('core_receipt',{}).get('full_verification')is True and gate.get('core_receipt',{}).get('passed')is True and not gate.get('remaining_owned',{'unknown':True})and bool(gate.get('known_pid_absence'))and all(gate['known_pid_absence'].values())and bool(gate.get('known_group_absence'))and all(gate['known_group_absence'].values())and not gate.get('interruptions',['unknown'])and prep.get('status')=='passed'and audit.get('schema')=='walkthu-duplicate-input-fresh-audit-result/v2'and audit.get('status')=='passed'and audit.get('failure')is None and audit.get('sourcePrePostHeldNow')is True and audit.get('historicalWholeWrapperStatus')=='failed'and audit.get('historicalWrapperSha256')==plan['gateReceipt']['sha256']and audit.get('applicationCoreStatus')=='passed'and audit.get('sourceBodies')==13370 and audit.get('installedBodies')==64826 and audit.get('aliases')==82 and audit.get('root')==plan['root']and audit.get('planSha256')==plan['freshAuditPlan']['sha256']and audit_terminal.get('actualToolExit')==0 and isinstance(audit_terminal.get('wholeBashSeconds'),(int,float))and 0<audit_terminal['wholeBashSeconds']<90 and audit_terminal.get('ownerEpochsAbsent')is True and audit_terminal.get('ownerGroupsAbsent')is True and audit_terminal.get('auditReceiptSha256')==plan['freshAudit']['sha256']and bool(audit_terminal.get('chain'))
def assert_output_capacity(decisions_bytes,seal_bytes,journal_bytes):
 forecast=decisions_bytes+seal_bytes+journal_bytes+4*M
 assert forecast<128*M,'complete decision+unlink+seal+receipt output forecast'
 return forecast
def unlink_validated(row,journal):
 # Called only after the complete external decision/reconstruction seal and
 # output-capacity check; this function itself still revalidates both bodies.
 handles=None
 try:
  decision,handles=row_check(row);assert decision=='eligible'
  original,copied=handles;assert identity(os.lstat(root))==p['root']['identity']
  assert identity(os.stat(copied[1],dir_fd=copied[0],follow_symlinks=False))==identity(copied[3])
  journal.write(json.dumps({'target':row['target'],'phase':'intent','sha256':row['sha256'],'copiedIdentity':identity(copied[3])},separators=(',',':'))+'\n');journal.flush();os.fsync(journal.fileno())
  os.unlink(copied[1],dir_fd=copied[0])
  os.lseek(original[2],0,os.SEEK_SET)
  with os.fdopen(os.dup(original[2]),'rb')as stream:assert hashlib.file_digest(stream,'sha256').hexdigest()==row['sha256']
  assert stable_stat(os.fstat(original[2]))==stable_stat(original[3])
  journal.write(json.dumps({'target':row['target'],'phase':'unlinked-original-held'},separators=(',',':'))+'\n')
  return True
 except (OSError,AssertionError,ValueError)as e:
  if handles is None:
   journal.write(json.dumps({'target':row['target'],'phase':'skip-revalidation','reason':type(e).__name__},separators=(',',':'))+'\n');return False
  raise
 finally:
  if handles:
   for handle in handles:close_body(handle)

# The pinned terminal evidence must be created independently AFTER whole Bash
# completion. A running/pending receipt, old gate, unknown outer exit or unknown
# owned epoch/group is insufficient. Require all terminal source guards PASS.
terminal=pin(p['wholeTerminal']);gate=pin(p['gateReceipt']);prep=pin(p['copyReceipt']);audit=pin(p['freshAudit']);audit_terminal=pin(p['freshAuditTerminal']);fresh_plan=pin(p['freshAuditPlan']);core=pin(p['coreReceipt']);controls=pin(p['authoredControls']);controls_terminal=pin(p['authoredControlsTerminal'])
assert exact_recovery_evidence_ok(terminal,gate,prep,audit,audit_terminal,p)
assert gate['core_receipt']==core and core['stage']=='full'and core['exit_code']==0 and all(core['phase_within_caps'].values())
assert fresh_plan['bounds']['completeSeconds']==90 and fresh_plan['failedWrapper']==p['gateReceipt']and fresh_plan['wholeTerminal']==p['wholeTerminal']
assert fresh_plan['sourceManifest']==p['sourceManifest']and fresh_plan['installedManifest']==p['installedManifest']and fresh_plan['root']==p['root']
assert controls['schema']=='walkthu-input-retirement-function-controls/v1'and controls['status']=='passed'and controls['actualFunctionSourceSha256']==p['tools']['runner']['sha256']and len(controls['controls'])>=25 and all(row['passed']is True for row in controls['controls'])and controls['elapsedSeconds']<30 and controls['pythonPeakRssBytes']<512*M
assert controls_terminal['actualToolExit']==0 and 0<controls_terminal['wholeBashSeconds']<30 and controls_terminal['ownerEpochsAbsent']is True and controls_terminal['ownerGroupsAbsent']is True and controls_terminal['controlsReceiptSha256']==p['authoredControls']['sha256']and controls_terminal['chain']
assert p['gateReceipt']['path'].startswith('/dev/shm/walkthu-full-gate-actual-')
assert gate['plan_sha256']=='9fa1b91a8ec4ae0ff55b1610af068ab323b1526033f8cfe6e0c5892de4162b6b'
assert p['sourceManifest']['sha256']==prep['sourceManifestSha256']and p['installedManifest']['sha256']==prep['dependencyManifestSha256']
planned_epochs={int(row['pid']):str(row['startTicks'])for row in p['epochs']}
assert all(planned_epochs.get(int(pid))==str(row['start_ticks'])for pid,row in gate['known_pid_epochs'].items())
assert {int(group)for group in p['groups']} >= {int(group)for group in gate['known_group_absence']}
assert {int(row['pid'])for row in p['epochs']} >= {40370,40369,40366} and {int(group)for group in p['groups']} >= {40369,40366}
assert all(planned_epochs.get(pid)==ticks for pid,ticks in {40370:'666621',40369:'666620',40366:'666617'}.items())
assert all(planned_epochs.get(int(row['pid']))==str(row['startTicks'])for row in audit_terminal['chain'])
assert {int(group)for group in p['groups']} >= {int(row['pgid'])for row in audit_terminal['chain']}
assert all(planned_epochs.get(int(row['pid']))==str(row['startTicks'])for row in controls_terminal['chain'])
assert {int(group)for group in p['groups']} >= {int(row['pgid'])for row in controls_terminal['chain']}
import subprocess
def main_held():
 for source_root in ['/workspace/scratch/indoor-runtime',str(root)]:
  assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=source_root,text=True,timeout=10).strip()=='b8fc9a7dedd9f487f62b8964e0ecba7fa74d233c'
  assert subprocess.check_output(['git','rev-parse','HEAD^{tree}'],cwd=source_root,text=True,timeout=10).strip()=='24da5c38216325cce57eabc0c95e41fb09117284'
 assert not subprocess.check_output(['git','status','--porcelain','--untracked-files=all'],cwd='/workspace/scratch/indoor-runtime',text=True,timeout=10).strip()
main_held()
absent();initial=observe('admission');assert initial['conservative']+512*M+128*M+G<15*G
sourceRows=pin(p['sourceManifest']);dependencyRows=pin(p['installedManifest']);rows=sourceRows+dependencyRows['files'];assert len(rows)==78196
assert len({r['target']for r in rows})==len(rows)
out.mkdir(mode=0o700)
try:
 with(out/'decisions.jsonl').open('x')as decisions:
  for row in rows:
   if decisionCount%128==0:observe('pre-mutation-inventory')
   decision=decide_row(row)
   if decision=='protected':protectedCount+=1
   if decision=='eligible':
    intent={'target':row['target'],'phase':'intent','sha256':row['sha256'],'copiedIdentity':{k:row['stat'][k]for k in ['st_dev','st_ino']}}
    success={'target':row['target'],'phase':'unlinked-original-held'}
    possibleSkip={'target':row['target'],'phase':'skip-revalidation','reason':'X'*64}
    encoded=lambda value:len((json.dumps(value,separators=(',',':'))+'\n').encode())
    predictedJournal+=max(encoded(intent)+encoded(success),encoded(possibleSkip))
   record=dict(row,decision=decision);decisions.write(json.dumps(record,separators=(',',':'))+'\n');decisionCount+=1
  decisions.flush();os.fsync(decisions.fileno())
 assert(out/'decisions.jsonl').stat().st_size<120*M
 absent();observe('before-decision-seal')
 decisionSeal={'schema':'walkthu-input-retirement-decisions/v2','count':decisionCount,'manifestPins':[p['sourceManifest'],p['installedManifest']],'terminalPins':[p['gateReceipt'],p['coreReceipt'],p['wholeTerminal'],p['copyReceipt'],p['freshAudit'],p['freshAuditTerminal'],p['freshAuditPlan'],p['authoredControls'],p['authoredControlsTerminal']],'decisionSha256':sha(out/'decisions.jsonl'),'root':p['root'],'aliases':dependencyRows['aliases'],'planSha256':a.sha256,'notYetUnlinked':True,'historicalWrapperStatus':'failed'}
 write_json(out/'decision-seal.json',decisionSeal);sealSha=sha(out/'decision-seal.json')
 # Exact path/string byte accounting for every possible eligible intent/result,
 # plus a conservative 4MiB aggregate/sample receipt reserve. Refuse BEFORE any
 # unlink if the complete journal cannot fit the preserved 128MiB output cap.
 outputForecast=assert_output_capacity((out/'decisions.jsonl').stat().st_size,(out/'decision-seal.json').stat().st_size,predictedJournal)
 # The reconstruction/decision manifest and its seal now exist durably BEFORE
 # the first mutation. Unlink intent is fsynced before each individual unlink.
 with(out/'unlinks.jsonl').open('x')as journal,(out/'decisions.jsonl').open()as decisions:
  for i,line in enumerate(decisions):
   if i%128==0:observe('individual-retirement');absent()
   row=json.loads(line)
   if row['decision']!='eligible':skipped+=1;continue
   if unlink_validated(row,journal):removed+=1;removedBytes+=row['bytes']
   else:skipped+=1
  journal.flush();os.fsync(journal.fileno())
 absent();main_held();final=observe('post-retirement')
except BaseException as e:failure=repr(e)
receipt={'schema':'walkthu-duplicate-input-retirement-result/v2','status':'passed'if failure is None else'failed','failure':failure,'planSha256':a.sha256,'historicalWrapperStatus':'failed','freshAuditSha256':p['freshAudit']['sha256'],'decisionSealSha256':sealSha,'removedBodies':removed,'removedLogicalBytes':removedBytes,'skippedBodies':skipped,'protectedBodies':protectedCount,'predictedJournalBytes':predictedJournal,'initial':initial,'final':final,'observedCapacityDelta':{d:final['free'][d]-initial['free'][d]for d in initial['free']}if final else None,'observedMemoryCurrentDelta':final['memoryCurrent']-initial['memoryCurrent']if final else None,'samples':samples,'elapsedSeconds':time.monotonic()-START,'limits':['Exact timed-postcheck wrapper remains FAILED; separate prospective fresh audit qualifies disposal only.','Individually validated duplicate input files only; generated outputs, aliases, worktree registration and all originals retained.','The worktree is intentionally not runnable after retirement; restoring exact pinned copies is required.','Capacity deltas are observed global filesystem/cgroup values, not exclusive attribution.','Resource/PID sampling is best effort; preexisting evidence and every skipped body remain.']}
write_json(out/'receipt.json',receipt)
observe('after-receipt-publication')
assert time.monotonic()-START<240
print(json.dumps({k:v for k,v in receipt.items()if k not in ['samples','limits']}),flush=True)
raise SystemExit(0 if failure is None else 1)
