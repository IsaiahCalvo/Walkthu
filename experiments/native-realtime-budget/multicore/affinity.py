# SPDX-License-Identifier: MIT
"""Read only owned process/task affinity; no cmdline or unrelated process scan."""
import json,os,pathlib

class AffinityError(RuntimeError):pass

def assert_affinity(actual,declared):
 if sorted(actual)!=declared:raise AffinityError('observed-affinity-does-not-equal-declared:'+str(sorted(actual))+' expected:'+str(declared))

def proc_record(pid,proc=pathlib.Path('/proc')):
 try:
  text=(proc/str(pid)/'stat').read_text();end=text.rfind(')');fields=text[end+2:].split()
  return {'pid':pid,'start_ticks':int(fields[19]),'comm':text[text.find('(')+1:end]}
 except (FileNotFoundError,ProcessLookupError):return None

class AffinityWatch:
 def __init__(self,folder,declared,root=None,proc=pathlib.Path('/proc'),affinity=os.sched_getaffinity):
  if declared!=[1,3,4]:raise AffinityError('explicit-three-core-resource-variant-required')
  self.folder=pathlib.Path(folder);self.declared=declared;self.root=root or os.getpid();self.proc=proc;self.get_affinity=affinity;self.ordinal=0;self.identities={};self.last=None;self.samples=0;self.total_tasks=0;self.observed_names=set();self.root_pid=None
 def sample(self,stage):
  self.ordinal+=1
  if self.ordinal>400:raise AffinityError('affinity-sample-count')
  queue=[self.root];seen=set();records=[]
  while queue:
   pid=queue.pop()
   if pid in seen:continue
   seen.add(pid)
   if len(seen)>512:raise AffinityError('owned-process-count')
   rec=proc_record(pid,self.proc)
   if rec is None:continue
   prior=self.identities.get(pid)
   if prior is not None and prior!=rec['start_ticks']:raise AffinityError('owned-pid-reused')
   self.identities[pid]=rec['start_ticks']
   try:tasks=list((self.proc/str(pid)/'task').iterdir())
   except FileNotFoundError:continue
   for task in tasks:
    if not task.name.isdecimal():continue
    tid=int(task.name)
    try:
     actual=sorted(self.get_affinity(tid));children=(task/'children').read_text().split()
    except (FileNotFoundError,ProcessLookupError):continue
    assert_affinity(actual,self.declared)
    queue.extend(int(x)for x in children)
    records.append({**rec,'tid':tid,'affinity':actual})
    if len(records)>4096:raise AffinityError('owned-task-count')
   self.observed_names.add(rec['comm'])
  if not any(x['pid']==self.root for x in records):raise AffinityError('supervisor-affinity-unobserved')
  row={'ordinal':self.ordinal,'stage':stage,'declared':self.declared,'owned_tasks':records}
  with(self.folder/'affinity-samples.jsonl').open('a')as out:out.write(json.dumps(row,separators=(',',':'))+'\n')
  self.last={'stage':stage,'tasks':len(records),'all_equal_declared':True};self.samples+=1;self.total_tasks+=len(records)
  return row
 @property
 def summary(self):return {'declared':self.declared,'samples':self.samples,'task_observations':self.total_tasks,'owned_processes_observed':len(self.identities),'observed_names':sorted(self.observed_names),'last':self.last,'clock_authority':'authored-JS-only-not-Android','sampling_limit':'only observed live owned tasks; processes ending between samples may be absent; no claim about unobserved task affinity'}
