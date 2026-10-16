"""MIT. Authored watchdog boundaries; no compiler or public numerical inputs."""
from pathlib import Path
import tempfile,json
from resource_watch import ResourceWatch,ResourceLimitError,LIMIT,RESERVE
count=0
def check(condition):
 global count
 assert condition;count+=1
def value(**extra):return {'anon':100,'shmem':200,'kernel':300,'memory_current':1000,'disk_free':RESERVE,'oom':{'oom':0,'oom_kill':0,'oom_group_kill':0},**extra}
def fails(w,reason):
 try:w.sample('authored-failure');assert False
 except ResourceLimitError as e:check(str(e)==reason)
with tempfile.TemporaryDirectory()as temp:
 folder=Path(temp)
 current=value();w=ResourceWatch(folder,reader=lambda:current);w.sample('before');check(w.summary['peak_conservative_bytes']==600)
 current=value(anon=LIMIT-500);w.sample('exact-limit');check(w.summary['peak_conservative_bytes']==LIMIT)
 current=value(anon=LIMIT-499);fails(w,'conservative-memory-limit')
 current=value(oom={'oom':0,'oom_kill':1,'oom_group_kill':0});fails(w,'cgroup-oom-counter-change')
 current=value(disk_free=RESERVE-1);fails(w,'disk-reserve')
 current=value(anon=-1);fails(w,'resource-invalid-observation')
 current=value();w.sample('after');check(w.summary['last']['stage']=='after')
 records=[json.loads(s)for s in(folder/'resource-samples.jsonl').read_text().splitlines()];check(records[-1]['ordinal']==7 and len(records)==6)
 missing=ResourceWatch(folder,cgroup=folder)
 try:missing.sample('missing-cgroup');assert False
 except FileNotFoundError:check(True)
print(json.dumps({'authored_resource_assertions':count,'compiler_run':False,'estimator_run':False}))
