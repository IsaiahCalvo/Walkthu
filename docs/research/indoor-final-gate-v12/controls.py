"""Authored resource/plan/owned-cleanup controls; never invoke npm or app tests."""
import copy
import ctypes
import importlib.util
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import unittest

HERE=Path(__file__).resolve().parent

def load(name):
    spec=importlib.util.spec_from_file_location(name,HERE/(name+'.py'));module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
watcher=load('resource_watch');runner=load('run')

def reading(**patch):
    result={'anon':1024,'shmem':2048,'kernel':4096,'memory_current':20*1024**3,'tmp_free':600*1024**2,'overlay_free':200*1024**2,'oom':{'oom':0,'oom_kill':0,'oom_group_kill':0}}
    result.update(patch);return result

class Controls(unittest.TestCase):
    def setUp(self):self.temp=tempfile.TemporaryDirectory(prefix='gate-v12-controls-',dir='/tmp');self.folder=Path(self.temp.name);self.watches=[]
    def tearDown(self):
        for w in self.watches:
            if not w.stream.closed:w.close()
        self.temp.cleanup()
    def watch(self,reader=None,clock=None):
        kw={'reader':reader or (lambda:reading())}
        if clock:kw['clock']=clock
        w=watcher.ResourceWatch(self.folder/(str(len(self.watches))+'.jsonl'),**kw);self.watches.append(w);return w
    def test_full_lifetime_exceeds_old950s_and_includes_cleanup_without_reset(self):
        now=[0];w=self.watch(clock=lambda:now[0])
        for i in range(7501):
            now[0]=i*.5;row=w.sample('cleanup' if i>7360 else 'full')
        self.assertEqual(w.count,7501);self.assertEqual(row['ordinal'],7501);self.assertEqual(row['monotonic_s'],3750)
        self.assertEqual(w.baseline,{'oom':0,'oom_kill':0,'oom_group_kill':0});self.assertLess(w.count,watcher.MAX_SAMPLES)
    def test_late_memory_breach_after_old_capacity_is_observed(self):
        value=[reading()];w=self.watch(reader=lambda:copy.deepcopy(value[0]))
        for _ in range(1905):w.sample('run')
        value[0]['anon']=watcher.LIMIT
        with self.assertRaisesRegex(watcher.ResourceLimitError,'conservative-memory'):w.sample('late')
        self.assertEqual(w.count,1906)
    def test_conservative_sum_includes_shmem_and_kernel(self):
        w=self.watch(reader=lambda:reading(anon=1,shmem=watcher.LIMIT,kernel=1))
        with self.assertRaisesRegex(watcher.ResourceLimitError,'conservative-memory'):w.sample('admission')
    def test_memory_current_is_reported_not_substituted_for_conservative_policy(self):
        w=self.watch();self.assertEqual(w.sample('run')['memory_current'],20*1024**3)
    def test_exact_limits_are_allowed(self):
        w=self.watch(reader=lambda:reading(anon=watcher.LIMIT-3,shmem=1,kernel=2,tmp_free=watcher.TMP_RESERVE,overlay_free=watcher.OVERLAY_RESERVE));w.sample('boundary')
    def test_tmp_and_overlay_reserves_are_independent(self):
        for key,limit,reason in [('tmp_free',watcher.TMP_RESERVE,'tmp-reserve'),('overlay_free',watcher.OVERLAY_RESERVE,'overlay-reserve')]:
            w=self.watch(reader=lambda k=key,n=limit:reading(**{k:n-1}))
            with self.assertRaisesRegex(watcher.ResourceLimitError,reason):w.sample('run')
    def test_every_oom_counter_increase_and_decrease_is_sticky(self):
        for key in ['oom','oom_kill','oom_group_kill']:
            value=[reading()];w=self.watch(reader=lambda:copy.deepcopy(value[0]));w.sample('before')
            value[0]['oom'][key]=1
            with self.assertRaisesRegex(watcher.ResourceLimitError,'oom-counter-change'):w.sample('cleanup')
            value[0]['oom'][key]=0
            with self.assertRaisesRegex(watcher.ResourceLimitError,'oom-counter-change'):w.sample('after')
            self.assertEqual(w.baseline,{'oom':0,'oom_kill':0,'oom_group_kill':0})
    def test_nonzero_baseline_is_not_reset_by_sampler(self):
        a=reading(oom={'oom':2,'oom_kill':1,'oom_group_kill':0});w=self.watch(reader=lambda:copy.deepcopy(a));w.sample('before');a['oom']['oom']=0
        with self.assertRaisesRegex(watcher.ResourceLimitError,'oom-counter-change'):w.sample('after')
        self.assertEqual(w.baseline['oom'],2)
    def test_boolean_negative_missing_invalid_observations_fail_closed(self):
        for patch in [{'anon':True},{'shmem':-1},{'kernel':1.5},{'oom':{'oom':0}}, {'oom':{'oom':False,'oom_kill':0,'oom_group_kill':0}}]:
            w=self.watch(reader=lambda p=patch:reading(**p))
            with self.assertRaises(watcher.ResourceLimitError):w.sample('bad')
    def test_missing_reader_and_clock_rollback_fail_sticky(self):
        w=self.watch(reader=lambda:(_ for _ in ()).throw(OSError('unreadable')))
        with self.assertRaisesRegex(watcher.ResourceLimitError,'unreadable'):w.sample('bad')
        now=[5];w=self.watch(clock=lambda:now[0]);w.sample('before');now[0]=4
        with self.assertRaisesRegex(watcher.ResourceLimitError,'clock-rollback'):w.sample('after')
    def test_capacity_exhaustion_never_silently_disables_guard(self):
        w=self.watch();w.count=watcher.MAX_SAMPLES
        with self.assertRaisesRegex(watcher.ResourceLimitError,'capacity-exhausted'):w.sample('after')
        self.assertEqual(w.count,watcher.MAX_SAMPLES)
    def test_evidence_output_is_exclusive(self):
        w=self.watch()
        with self.assertRaises(FileExistsError):watcher.ResourceWatch(w.output)
    def test_template_and_stage_substitution_cannot_launch(self):
        p=json.loads((HERE/'plan-template.json').read_text())
        with self.assertRaisesRegex(RuntimeError,'No released'):runner.validate_plan(p)
        p['release']=True;runner.validate_plan(p)
        for change in [{'command':['npm','run','test:web']},{'workers':2},{'workers':True},{'node_options':'--max-old-space-size=3072'},{'outer_cap_s':4000},{'resource_samples_capacity':1900}]:
            bad={**p,**change}
            with self.assertRaises(RuntimeError):runner.validate_plan(bad)
    def test_changed_and_missing_tool_are_terminal_failures_without_throwing_away_receipt(self):
        path=self.folder/'tool.py';path.write_text('original')
        tools={'owned':{'path':str(path),'sha256':runner.digest(path)}}
        self.assertEqual(runner.tool_failures(tools),[])
        path.write_text('changed');self.assertEqual(runner.tool_failures(tools),['changed: owned'])
        path.unlink();self.assertTrue(runner.tool_failures(tools)[0].startswith('unreadable: owned:'))
    def test_protected_tree_additions_do_not_change_original_supervisor_caps_or_command(self):
        import ast
        source=(HERE.parents[2]/'scripts/check-application-gate.py').read_text()
        tree=ast.parse(source)
        paths=next(ast.literal_eval(n.value) for n in tree.body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='source_paths' for t in n.targets))
        for path in ['scripts','experiments/basalt-generic-context','experiments/basalt-generic-native-worker']:self.assertIn(path,paths)
        commands=next(ast.literal_eval(n.value) for n in tree.body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='commands' for t in n.targets))
        self.assertEqual(commands['full'],['npm','run','verify:lint'])
        for literal in ["'execution_cap_s': 3600","'preflight_cap_s': 30", "'postcheck_cap_s': 30", "'cleanup_cap_s': 20"]:self.assertIn(literal,source)
    def test_actual_detached_child_is_reaped_by_owned_cleanup(self):
        self.assertEqual(ctypes.CDLL(None,use_errno=True).prctl(36,1,0,0,0),0)
        code="import subprocess,sys; p=subprocess.Popen([sys.executable,'-c','import time; time.sleep(10)'],start_new_session=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);print(p.pid,flush=True)"
        child=subprocess.Popen([sys.executable,'-c',code],start_new_session=True,stdout=subprocess.PIPE,text=True)
        pid=None
        try:
            pid=int(child.stdout.readline());child.wait(timeout=3)
            self.assertTrue(any(x['pid']==pid for x in runner.owned()))
            w=self.watch();w.sample('cleanup-start');result=runner.cleanup(child,3);w.sample('cleanup-end')
            self.assertEqual(result['remaining'],[]);self.assertLessEqual(result['elapsed_s'],3)
            self.assertFalse(Path('/proc',str(pid)).exists())
        finally:
            runner.cleanup(child,3)
            if child.stdout:child.stdout.close()

if __name__=='__main__':unittest.main(verbosity=2)
