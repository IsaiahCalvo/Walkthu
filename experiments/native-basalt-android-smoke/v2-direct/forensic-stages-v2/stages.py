"""MIT. Prospective forensic phase guards; no SDK read occurs on import."""
import hashlib
import time

MIB=1024**2
OUTER_SECONDS=3870 # Unchanged3990 caller minus conservative120 admission reserve.
POSTGUARD_SECONDS=60
COPY_SECONDS=30
FINAL_RESERVE_SECONDS=30

class ForensicStages:
    def __init__(self,outer_started,observe,now=time.monotonic):
        self.now=now;self.observe=observe;self.outer_end=outer_started+OUTER_SECONDS
        self.deadline=None;self.copy_started=None
        self.facts={'schema':'walkthu-NEW-forensic-phases/v2','outer_allowance_s':OUTER_SECONDS,
            'SDK_postguard_cap_s':POSTGUARD_SECONDS,'copy_cap_s':COPY_SECONDS,
            'final_cleanup_publication_reserve_s':FINAL_RESERVE_SECONDS,'status':'not-started'}

    def guard(self,deadline):
        stamp=self.now()
        if stamp>=deadline:raise TimeoutError('forensic-phase-or-whole-reserve-cap')
        seen=self.observe()
        if seen['anon_shmem_kernel_bytes']>15*1024**3:raise RuntimeError('forensic-shared-memory-cap')
        if any(seen['events'][key]!=0 for key in ('oom','oom_kill','oom_group_kill')):
            raise RuntimeError('forensic-OOM-observation')
        if seen['workspace_free_bytes']<128*MIB or seen['tmp_free_bytes']<512*MIB:
            raise RuntimeError('forensic-filesystem-floor')
        # Observation itself is charged, including a delayed successful sample.
        stamp=self.now()
        if stamp>=deadline:raise TimeoutError('forensic-phase-or-whole-reserve-cap')
        return stamp

    def begin_postguard(self):
        self.post_started=self.now()
        self.deadline=min(self.post_started+POSTGUARD_SECONDS,self.outer_end-COPY_SECONDS-FINAL_RESERVE_SECONDS)
        self.facts.update(status='SDK-postguard-started',SDK_postguard_started=self.post_started)
        self.guard(self.deadline)

    def digest(self,path,opener=open):
        result=hashlib.sha256()
        self.guard(self.deadline)
        with opener(path,'rb')as source:
            while True:
                self.guard(self.deadline)
                block=source.read(MIB)
                self.guard(self.deadline)
                if not block:break
                result.update(block)
        self.guard(self.deadline)
        return result.hexdigest()

    def finish_postguard(self):
        self.facts['SDK_postguard_observed_s']=self.now()-self.post_started
        self.guard(self.deadline)
        self.facts['status']='SDK-postguard-complete'

    def begin_copy(self):
        if self.facts['status']!='SDK-postguard-complete':raise RuntimeError('SDK-postguard-not-complete')
        self.copy_started=self.now()
        # Full30s copy plus30s final reserve must fit; no shortened copy is advertised.
        if self.copy_started+COPY_SECONDS+FINAL_RESERVE_SECONDS>self.outer_end:
            raise TimeoutError('insufficient-whole-budget-for-full-copy-and-final-reserve')
        self.deadline=self.copy_started+COPY_SECONDS
        self.facts.update(status='copy-started',copy_started=self.copy_started)
        return self.remaining_copy()

    def remaining_copy(self):
        return self.deadline-self.guard(self.deadline)

    def finish_copy(self,exit_code):
        self.facts.update(copy_exit=exit_code,copy_observed_s=self.now()-self.copy_started)
        self.guard(self.deadline)
        if exit_code!=0:raise RuntimeError('forensic-copy-command-failed')
        self.facts['status']='copy-complete'
