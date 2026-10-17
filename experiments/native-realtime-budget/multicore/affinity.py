# SPDX-License-Identifier: MIT
"""Owned resource observations only; never changes affinity or reads command lines."""
import json,os,pathlib,time
class AffinityError(RuntimeError):pass

def parse_cpuset(text):
 out=set()
 for part in text.strip().split(','):
  pair=part.split('-')
  if len(pair)>2 or any(not x.isdecimal()for x in pair):raise AffinityError('invalid-cpuset')
  a=int(pair[0]);b=int(pair[-1])
  if not 0<=a<=b<=4095:raise AffinityError('invalid-cpuset')
  out.update(range(a,b+1))
 if not out:raise AffinityError('empty-cpuset')
 return sorted(out)

def assert_affinity(actual,allowed,exact=False):
 if not actual or (sorted(actual)!=allowed if exact else not set(actual)<=set(allowed)):
  raise AffinityError('observed-affinity-outside-resource-envelope:'+str(sorted(actual))+' expected:'+str(allowed))

def proc_record(pid,proc=pathlib.Path('/proc')):
 try:
  text=(proc/str(pid)/'stat').read_text();end=text.rfind(')');fields=text[end+2:].split()
  return {'pid':pid,'start_ticks':int(fields[19]),'ppid':int(fields[1]),'comm':text[text.find('(')+1:end]}
 except (FileNotFoundError,ProcessLookupError):return None

class AffinityWatch:
 def __init__(self,folder,declared,allowed,cpu_max,root=None,proc=pathlib.Path('/proc'),cgroup=pathlib.Path('/sys/fs/cgroup'),affinity=os.sched_getaffinity):
  if declared!=[3,4]or allowed!=[0,1,2,3,4]:raise AffinityError('explicit-observed-managed-cpuset-envelope-required')
  if cpu_max!='800000 200000':raise AffinityError('explicit-four-CPU-quota-required')
  self.folder=pathlib.Path(folder);self.declared=declared;self.allowed=allowed;self.cpu_max=cpu_max;self.root=root or os.getpid();self.proc=proc;self.cgroup=cgroup;self.get_affinity=affinity;self.ordinal=0;self.record_ordinal=0;self.identities={};self.task_identities={};self.last=None;self.samples=0;self.total_tasks=0;self.observed_names=set();self.observed_masks=set();self.runner=None;self.maximum_sample_ms=0
  try:(self.proc/str(self.root)/'task'/str(self.root)/'children').stat();self.children_file_state='available'
  except FileNotFoundError:self.children_file_state='unsupported'
  self.traversal_method='bounded-proc-stat-ppid-index'
 def append(self,record):
  self.record_ordinal+=1
  if self.record_ordinal>131072:raise AffinityError('affinity-observation-cap')
  row={'observation':self.record_ordinal,'stage':self.stage,'read_method':'proc-stat-startticks/OS-sched_getaffinity','children_file_state':self.children_file_state,'traversal_method':self.traversal_method,**record}
  # Close the append before ANY validation can raise: offending evidence survives.
  with(self.folder/'affinity-observations.jsonl').open('a')as out:out.write(json.dumps(row,separators=(',',':'))+'\n')
  return row
 def envelope(self):
  cpus=parse_cpuset((self.cgroup/'cpuset.cpus.effective').read_text());quota=(self.cgroup/'cpu.max').read_text().strip()
  if cpus!=self.allowed or quota!=self.cpu_max:raise AffinityError('actual-cgroup-resource-envelope-changed')
 def observe_task(self,process,tid,exact=None):
  task=proc_record(tid,self.proc/str(process['pid'])/'task');actual=None;failure=None
  try:actual=sorted(self.get_affinity(tid))
  except OSError as e:failure=type(e).__name__
  try:exe=os.readlink(self.proc/str(process['pid'])/'exe')
  except OSError:exe=None
  rec=self.append({**process,'tid':tid,'task_start_ticks':None if task is None else task['start_ticks'],'affinity':actual,'affinity_error':failure,'executable':exe,'role':'supervisor'if process['pid']==self.root else'owned-task-role-not-inferred'})
  if task is None or process['start_ticks']<=0 or task['start_ticks']<=0 or failure or actual is None:raise AffinityError('owned-task-identity-or-affinity-unavailable')
  identity=(process['pid'],process['start_ticks'],task['start_ticks']);prior=self.task_identities.get(tid)
  if prior is not None and prior!=identity:raise AffinityError('owned-task-identity-reused')
  self.task_identities[tid]=identity
  if process['pid']in self.identities and self.identities[process['pid']]!=process['start_ticks']:raise AffinityError('owned-pid-reused')
  self.identities[process['pid']]=process['start_ticks']
  assert_affinity(actual,self.allowed)
  if process['pid']==self.root:assert_affinity(actual,self.declared,exact=True)
  if exact is not None:assert_affinity(actual,exact,exact=True)
  self.observed_masks.add(tuple(actual));self.observed_names.add(process['comm']);return rec
 def bind_runner(self,pid,executable):
  self.stage='direct-runner-inheritance';self.envelope();rec=proc_record(pid,self.proc)
  if rec is None:raise AffinityError('runner-identity-unavailable')
  row=self.observe_task(rec,pid,exact=self.declared)
  if rec['ppid']!=self.root or row['executable']!=str(pathlib.Path(executable).resolve()):raise AffinityError('runner-owner-or-executable-mismatch')
  self.runner={'pid':pid,'start_ticks':rec['start_ticks'],'executable':row['executable'],'inherited_affinity':row['affinity']}
 def sample(self,stage):
  begin=time.monotonic();self.stage=stage;self.ordinal+=1;self.envelope()
  if self.ordinal>400:raise AffinityError('affinity-sample-count')
  index={}
  for entry in self.proc.iterdir():
   if not entry.name.isdecimal():continue
   if len(index)>16384:raise AffinityError('process-metadata-count')
   rec=proc_record(int(entry.name),self.proc)
   if rec is not None:index[rec['pid']]=rec
  queue=[self.root];seen=set();count=0;root_observed=False
  while queue:
   pid=queue.pop()
   if pid in seen:continue
   seen.add(pid)
   if len(seen)>512:raise AffinityError('owned-process-count')
   rec=index.get(pid)
   if rec is None:continue
   queue.extend(x['pid']for x in index.values()if x['ppid']==pid)
   try:tasks=list((self.proc/str(pid)/'task').iterdir())
   except FileNotFoundError:continue
   for task in tasks:
    if not task.name.isdecimal():continue
    self.observe_task(rec,int(task.name));count+=1
    if pid==self.root:root_observed=True
    if count>4096:raise AffinityError('owned-task-count')
  if not root_observed:raise AffinityError('supervisor-affinity-unobserved')
  elapsed=(time.monotonic()-begin)*1000;self.maximum_sample_ms=max(self.maximum_sample_ms,elapsed);self.last={'stage':stage,'tasks':count,'resource_envelope_validated':True,'sample_ms':elapsed};self.samples+=1;self.total_tasks+=count
  return self.last
 @property
 def summary(self):return {'supervisor_and_initial_runner_affinity':self.declared,'allowed_owned_task_affinity':self.allowed,'cpu_max':self.cpu_max,'quota_CPUs':4,'exclusive_core_claim':False,'children_file_state':self.children_file_state,'traversal_method':self.traversal_method,'samples':self.samples,'persisted_observations':self.record_ordinal,'task_observations':self.total_tasks,'owned_processes_observed':len(self.identities),'observed_names':sorted(self.observed_names),'observed_masks':[list(x)for x in sorted(self.observed_masks)],'runner_inheritance':self.runner,'maximum_sample_ms':self.maximum_sample_ms,'last':self.last,'clock_authority':'authored-JS-only-not-Android','sampling_limit':'only live observed owned tasks; processes ending between samples may be unobserved; offending observations appended before validation'}
