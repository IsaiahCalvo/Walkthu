#!/usr/bin/env python3
"""Authored pure guard controls; UNRUN until separately admitted. No SDK bodies."""
import ast,difflib,hashlib,importlib.util,io,unittest
from pathlib import Path
from stages import ForensicStages,MIB
HERE=Path(__file__).resolve().parent
class Clock:
    value=0.
    def __call__(self):return self.value

def healthy():return {'anon_shmem_kernel_bytes':15*1024**3,'events':{'oom':0,'oom_kill':0,'oom_group_kill':0},'workspace_free_bytes':128*MIB,'tmp_free_bytes':512*MIB}
def instance():
    clock=Clock();return ForensicStages(0,healthy,clock),clock
class Controls(unittest.TestCase):
    def test_SDK_time_does_not_reduce_fresh_copy(self):
        phases,clock=instance();phases.begin_postguard();clock.value=23.847790819
        phases.finish_postguard();self.assertAlmostEqual(phases.begin_copy(),30.,places=12)
        self.assertAlmostEqual(phases.facts['SDK_postguard_observed_s'],23.847790819)
        clock.value+=29.999;phases.finish_copy(0);self.assertEqual(phases.facts['status'],'copy-complete')
    def test_exact_phase_deadlines_refuse_and_retain_actual(self):
        phases,clock=instance();phases.begin_postguard();clock.value=60
        with self.assertRaises(TimeoutError):phases.finish_postguard()
        self.assertEqual(phases.facts['SDK_postguard_observed_s'],60)
        phases,clock=instance();phases.begin_postguard();phases.finish_postguard();phases.begin_copy();clock.value=30
        with self.assertRaises(TimeoutError):phases.finish_copy(0)
        self.assertEqual(phases.facts['copy_exit'],0);self.assertEqual(phases.facts['copy_observed_s'],30)
    def test_whole_reserve_no_partial_copy_or_missing_postguard(self):
        phases,clock=instance()
        with self.assertRaises(RuntimeError):phases.begin_copy()
        clock.value=3810
        with self.assertRaises(TimeoutError):phases.begin_postguard()
        phases,clock=instance();phases.begin_postguard();phases.finish_postguard();clock.value=3810.001
        with self.assertRaises(TimeoutError):phases.begin_copy()
        self.assertNotEqual(phases.facts['status'],'copy-started')
    def test_delayed_resource_observation_is_charged(self):
        phases,clock=instance()
        def delayed():clock.value=60;return healthy()
        phases.observe=delayed
        with self.assertRaises(TimeoutError):phases.begin_postguard()
    def test_all_three_OOM_and_unknown_refuse(self):
        for key in ('oom','oom_kill','oom_group_kill'):
            phases,clock=instance();seen=healthy();seen['events'][key]=1;phases.observe=lambda:seen
            with self.assertRaises(RuntimeError):phases.begin_postguard()
        phases,clock=instance();seen=healthy();del seen['events']['oom_group_kill'];phases.observe=lambda:seen
        with self.assertRaises(KeyError):phases.begin_postguard()
    def test_capacity_boundary_accepts_exact_floors(self):
        phases,clock=instance();phases.begin_postguard()
        for key in ('workspace_free_bytes','tmp_free_bytes','anon_shmem_kernel_bytes'):
            phases,clock=instance();seen=healthy();seen[key]+=1 if key=='anon_shmem_kernel_bytes'else-1;phases.observe=lambda:seen
            with self.assertRaises(RuntimeError):phases.begin_postguard()
    def test_digest_checks_during_each_MiB_and_after_reads(self):
        phases,clock=instance();phases.begin_postguard()
        body=b'x'*(MIB+1)
        self.assertEqual(phases.digest('authored',lambda *_:io.BytesIO(body)),hashlib.sha256(body).hexdigest())
        class Delayed(io.BytesIO):
            def read(self,n):clock.value=60;return super().read(n)
        with self.assertRaises(TimeoutError):phases.digest('authored',lambda *_:Delayed(body))
    def test_nonzero_copy_never_promoted(self):
        phases,clock=instance();phases.begin_postguard();phases.finish_postguard();phases.begin_copy()
        with self.assertRaises(RuntimeError):phases.finish_copy(1)
        self.assertEqual(phases.facts['copy_exit'],1);self.assertNotEqual(phases.facts['status'],'copy-complete')
    def test_actual_frozen_source_reversible_delta_and_anchors(self):
        source=Path('/workspace/scratch/native-basalt-android-smoke-external/RAM-warm-rebind-3f26128e5e46435fbcaefe236a112a76/bound/runtime-source/run.py')
        original=source.read_bytes()
        self.assertEqual(hashlib.sha256(original).hexdigest(),'4eda105a21c6799b11f90bdbebd68198de16807a60db4ea705536a9ba9bdc90c')
        spec=importlib.util.spec_from_file_location('prospective_forensic_prepare',HERE/'prepare_ram_v2.py')
        module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
        old=original.decode();new=module.amend(old);ast.parse(new)
        delta=list(difflib.ndiff(old.splitlines(True),new.splitlines(True)))
        self.assertEqual(''.join(difflib.restore(delta,1)),old)
        self.assertEqual(''.join(difflib.restore(delta,2)),new)
        self.assertNotIn('remaining = 30 - (time.monotonic() - before)',new)
        self.assertIn('quarantine.wait(timeout=stages.remaining_copy())',new)
        with self.assertRaises(ValueError):module.amend(old+'\nfrom ram_watch import RamWatch\n')
if __name__=='__main__':unittest.main()
