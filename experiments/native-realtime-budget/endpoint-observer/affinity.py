# SPDX-License-Identifier: MIT
"""Endpoint/fatal affinity evidence. Healthy running checks do not scan proc/tasks."""
import importlib.util,pathlib,os,time
path=pathlib.Path(__file__).resolve().parent.parent/'multicore/affinity.py'
spec=importlib.util.spec_from_file_location('endpoint_upstream_affinity',path);base=importlib.util.module_from_spec(spec);spec.loader.exec_module(base)
AffinityError=base.AffinityError
class AffinityWatch(base.AffinityWatch):
 def __init__(self,*args,**kwargs):
  super().__init__(*args,**kwargs);self.running_checks=0;self.running_max_ms=0;self.running_total_ms=0
 def failure_record(self,reason,actual=None,error=None):
  process=base.proc_record(self.root,self.proc);task=base.proc_record(self.root,self.proc/str(self.root)/'task')
  try:exe=os.readlink(self.proc/str(self.root)/'exe')
  except OSError:exe=None
  rec=process or {'pid':self.root,'start_ticks':None,'ppid':None,'comm':None}
  self.append({**rec,'tid':self.root,'task_start_ticks':None if task is None else task['start_ticks'],'affinity':actual,'affinity_error':error if reason=='supervisor-affinity-unavailable'else None,'fatal_guard_error':error,'executable':exe,'role':'supervisor','fatal_guard':reason,'read_method':'OS-sched_getaffinity+current-cgroup; identity-detail-on-failure-only'})
 def sample(self,stage):
  if stage!='running':return super().sample(stage)
  begin=time.monotonic();self.stage=stage;self.running_checks+=1
  if self.running_checks>400:raise AffinityError('running-check-cap')
  try:self.envelope()
  except BaseException as e:
   try:mask=sorted(self.get_affinity(self.root))
   except OSError:mask=None
   self.failure_record('actual-cgroup-resource-envelope-unavailable-or-changed',mask,type(e).__name__);raise
  try:mask=sorted(self.get_affinity(self.root))
  except OSError as e:
   self.failure_record('supervisor-affinity-unavailable',None,type(e).__name__);raise AffinityError('supervisor-affinity-unavailable')from e
  if mask!=self.declared:
   self.failure_record('supervisor-affinity-mismatch',mask);raise AffinityError('supervisor-affinity-mismatch')
  elapsed=(time.monotonic()-begin)*1000;self.running_max_ms=max(self.running_max_ms,elapsed);self.running_total_ms+=elapsed
  return {'stage':stage,'current_cgroup_and_supervisor_mask_validated':True,'running_child_task_affinity':'UNOBSERVED','check_ms':elapsed}
 @property
 def summary(self):
  return {**super().summary,'observation_mode':'full-initial/direct-runner/final-endpoints-and-fatal-only/v1','running_resource_checks':self.running_checks,'running_check_maximum_ms':self.running_max_ms,'running_check_total_ms':self.running_total_ms,'running_child_task_affinity':'UNOBSERVED; declared managed envelope is checked through actual cgroup, not individual running masks','healthy_running_proc_scans':0,'healthy_running_task_identity_reads':0,'healthy_running_executable_reads':0,'healthy_running_observation_file_appends':0,'timing_claim':'source-backed overhead reduction hypothesis only; no throughput attribution'}
