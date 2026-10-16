"""MIT. Read-only cgroup/disk guard; caller cleans up only its owned process group."""
from pathlib import Path
import json,os,time
LIMIT=15*1024**3
RESERVE=512*1024**2
class ResourceLimitError(RuntimeError):pass
class ResourceWatch:
 def __init__(self,folder,cgroup=Path('/sys/fs/cgroup'),reader=None):
  self.folder=Path(folder);self.cgroup=Path(cgroup);self.reader=reader or self.read;self.baseline=None;self.count=0
  self.summary={'conservative_limit_bytes':LIMIT,'disk_reserve_bytes':RESERVE,'sample_period_s':.5,'peak_conservative_bytes':0,'peak_memory_current_bytes':0,'minimum_disk_free_bytes':None,'oom_baseline':None,'last':None}
 def read(self):
  stats=dict(line.split()for line in(self.cgroup/'memory.stat').read_text().splitlines())
  events=dict(line.split()for line in(self.cgroup/'memory.events').read_text().splitlines())
  values={k:int(stats[k])for k in ['anon','shmem','kernel']}
  values['memory_current']=int((self.cgroup/'memory.current').read_text());values['oom']={k:int(events[k])for k in ['oom','oom_kill','oom_group_kill']}
  fs=os.statvfs(self.folder);values['disk_free']=fs.f_bavail*fs.f_frsize
  return values
 def sample(self,stage):
  value=self.reader();self.count+=1
  if self.count>1900:raise ResourceLimitError('resource-sample-count')
  total=sum(value[k]for k in ['anon','shmem','kernel']);oom=value['oom']
  if any(not isinstance(value[k],int)or value[k]<0 for k in ['anon','shmem','kernel','memory_current','disk_free'])or set(oom)!={'oom','oom_kill','oom_group_kill'}or any(not isinstance(v,int)or v<0 for v in oom.values()):raise ResourceLimitError('resource-invalid-observation')
  if self.baseline is None:self.baseline=dict(oom);self.summary['oom_baseline']=self.baseline
  row={**value,'conservative_bytes':total,'stage':stage,'monotonic_s':time.monotonic(),'ordinal':self.count}
  self.summary['last']=row;self.summary['peak_conservative_bytes']=max(self.summary['peak_conservative_bytes'],total);self.summary['peak_memory_current_bytes']=max(self.summary['peak_memory_current_bytes'],value['memory_current']);self.summary['minimum_disk_free_bytes']=value['disk_free']if self.summary['minimum_disk_free_bytes']is None else min(self.summary['minimum_disk_free_bytes'],value['disk_free'])
  with(self.folder/'resource-samples.jsonl').open('a')as out:out.write(json.dumps(row,separators=(',',':'))+'\n')
  if total>LIMIT:raise ResourceLimitError('conservative-memory-limit')
  if oom!=self.baseline:raise ResourceLimitError('cgroup-oom-counter-change')
  if value['disk_free']<RESERVE:raise ResourceLimitError('disk-reserve')
  return row
