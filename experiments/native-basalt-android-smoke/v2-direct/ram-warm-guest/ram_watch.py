"""MIT. Best-effort0.5s sampler, NOT a hard quota or reserved physical RAM."""
import os
from pathlib import Path
import signal
import threading
import time

COPY_BYTES=660180992
GROWTH_BYTES=256*1024**2
ALLOCATION_LIMIT=COPY_BYTES+GROWTH_BYTES


def allocated(root):
    return root.lstat().st_blocks*512+sum(p.lstat().st_blocks*512 for p in root.rglob('*'))


def sample(avd,workspace,events):
    cgroup=Path('/sys/fs/cgroup');memory=dict((k,int(v))for k,v in (line.split()for line in (cgroup/'memory.stat').read_text().splitlines()))
    now_events=dict((k,int(v))for k,v in (line.split()for line in (cgroup/'memory.events').read_text().splitlines()))
    usage=allocated(Path(avd));baseline=sum(memory[k]for k in ('anon','shmem','kernel'))
    if usage>ALLOCATION_LIMIT:raise RuntimeError('NEW-AVD-sampled-copy-plus256MiB-growth-limit')
    if baseline>=15*1024**3 or any(now_events.get(k,0)>events.get(k,0)for k in ('oom','oom_kill','oom_group_kill')):raise RuntimeError('RAM-AVD-shared-memory-OOM-stop')
    for path,floor in ((workspace,128*1024**2),('/tmp',512*1024**2)):
        v=os.statvfs(path)
        if v.f_bavail*v.f_frsize<floor:raise RuntimeError('RAM-AVD-workspace128-or-tmp512-floor')
    return {'AVD_allocated_bytes':usage,'AVD_growth_bytes':max(0,usage-COPY_BYTES),'shared_anon_shmem_kernel_bytes':baseline,'clock_monotonic_ns':time.monotonic_ns()}


class RamWatch:
    def __init__(self,avd,workspace):
        self.avd,self.workspace=Path(avd),Path(workspace)
        self.events=dict((k,int(v))for k,v in (line.split()for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines()))
        self.stop_event=threading.Event();self.thread=None;self.failure=None;self.latest=None;self.count=0;self.max_gap_ns=0;self.prior=None
    def observe(self):
        result=sample(self.avd,self.workspace,self.events);now=result['clock_monotonic_ns']
        if self.prior is not None:self.max_gap_ns=max(self.max_gap_ns,now-self.prior)
        self.prior=now;self.latest=result;self.count+=1
    def start(self):
        self.observe()
        def run():
            while not self.stop_event.wait(.5):
                try:self.observe()
                except BaseException as error:
                    self.failure=type(error).__name__+':'+str(error)
                    # Existing main-thread signal handler owns failure cleanup.
                    os.kill(os.getpid(),signal.SIGTERM)
                    break
        self.thread=threading.Thread(target=run,name='NEW-RAM-AVD-sampled-watch',daemon=True);self.thread.start();return self
    def finish(self):
        self.stop_event.set()
        if self.thread:self.thread.join(timeout=1)
        alive=self.thread is not None and self.thread.is_alive()
        if not alive and self.failure is None:
            try:self.observe()
            except BaseException as error:self.failure=type(error).__name__+':'+str(error)
        return {'schema':'walkthu-new-RAM-AVD-sampled-watch/v1','samples':self.count,'latest':self.latest,'largest_observed_sample_gap_ns':self.max_gap_ns,
            'requested_interval_s':.5,'failure':self.failure,'thread_alive_after_join':alive,
            'scope':'sampled best-effort allocated-block and shared-memory checks, not hard quota/reservation or continuous enforcement'}
