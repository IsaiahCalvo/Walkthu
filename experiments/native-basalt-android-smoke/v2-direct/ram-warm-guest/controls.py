"""MIT. Authored RAM-budget/source controls; never Android or disk-copy proof."""
import ast
import contextlib
import hashlib
import io
import json
from pathlib import Path
from types import SimpleNamespace
import sys
import tempfile
import unittest
from unittest.mock import patch
HERE=Path(__file__).resolve().parent;sys.path.insert(0,str(HERE))
import prepare_ram
import ram_watch


def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()


class Source(unittest.TestCase):
    def test_actual_source_overlay_only_preserves_old_native_and_new_finite_budget(self):
        original=Path('/workspace/scratch/indoor-runtime/experiments/android-cloud-runtime')
        before={p.name:sha(p)for p in original.glob('*.py')}
        with tempfile.TemporaryDirectory(prefix='native-basalt-android-smoke-guest-RAM-controls-',dir='/workspace/scratch')as temp:
            root=Path(temp);abi={'artifact_sha256':'a'*64,'case_sha256':'b'*64};direct=dict(abi,source_receipt_sha256='c'*64,facade_sha256='d'*64)
            binding=root/'abi.json';binding.write_text(json.dumps(abi));dual=root/'dual.json';dual.write_text(json.dumps({'abi1':abi,'direct_v2':direct}))
            args=['prepare','--runtime-source',str(original),'--expected-run-sha256',before['run.py'],'--binding',str(binding),'--binding-sha256',sha(binding),'--dual-binding',str(dual),'--dual-binding-sha256',sha(dual),'--output',str(root/'source'),'--run-output-root',str(root/'never-created')]
            with patch.object(sys,'argv',args),contextlib.redirect_stdout(io.StringIO()):prepare_ram.main()
            out=root/'source';meta=json.loads((out/'RAM-overlay.json').read_bytes());self.assertEqual(len(meta['source_files_sha256']),17);self.assertFalse(meta['release']);self.assertFalse((root/'never-created').exists())
            for p in out.glob('*.py'):ast.parse(p.read_bytes())
            run=(out/'run.py').read_text();self.assertIn("'size=6G,mode=0700'",run);self.assertIn("'-memory', '1792'",run);self.assertIn("'-partition-size', '6144'",run);self.assertIn("'disk.dataPartition.size=6G'",run)
            self.assertIn('remaining = 30 -',run);self.assertIn('not args.retain_stopped_avd',run);self.assertIn('ram_watch = RamWatch(avds, root).start()',run);self.assertIn("receipt['ram_AVD_watch'] = ram_watch.finish()",run)
            self.assertIn('660180992 + (256 + 64 + 128) * MIB',run)
            self.assertIn('3758096384 + 268435456 + 134217728',run)
            self.assertIn('< 128 * MIB:',(out/'quarantine_avd.py').read_text());self.assertIn('estimate > 15 * 1024 ** 3',(out/'quarantine_avd.py').read_text())
        self.assertEqual(before,{p.name:sha(p)for p in original.glob('*.py')})


    def test_copier_admission_uses_the_same128MiB_boundary(self):
        original=Path('/workspace/scratch/indoor-runtime/experiments/android-cloud-runtime/quarantine_avd.py').read_text()
        source=prepare_ram.amend_quarantine(original);tree=ast.parse(source)
        node=next(n for n in ast.walk(tree)if isinstance(n,ast.If)and 'estimated_copy + 128 * MIB' in ast.get_source_segment(source,n.test))
        code=compile(ast.Module(body=[node],type_ignores=[]),'<same-generated-copy-storage-admission>','exec')
        estimated=916*1024**2;floor=128*1024**2
        # Near128MiB and below the old512MiB floor genuinely passes this branch.
        namespace={'available':SimpleNamespace(f_bavail=estimated+floor,f_frsize=1),'estimated_copy':estimated,'MIB':1024**2,'result':{},'save':lambda:None}
        exec(code,namespace);self.assertEqual(namespace['result'],{})
        namespace['available'].f_bavail-=1
        with self.assertRaises(ValueError):exec(code,namespace)
        self.assertEqual(namespace['result']['copy_storage_admission']['required_reserve_bytes'],floor)


class Watch(unittest.TestCase):
    def setUp(self):
        self.current=100;self.events={'oom':0,'oom_kill':0,'oom_group_kill':0};self.baseline=10*1024**3
        self.resources=SimpleNamespace(f_bavail=2048*1024**2,f_frsize=1)
    def sample(self):
        def read(path):
            if path.name=='memory.stat':return 'anon '+str(self.baseline)+'\nshmem 0\nkernel 0\n'
            if path.name=='memory.events':return '\n'.join(k+' '+str(v)for k,v in self.events.items())
            raise AssertionError('unexpected-read')
        with patch.object(ram_watch.Path,'read_text',read),patch.object(ram_watch,'allocated',lambda _:self.current),patch.object(ram_watch.os,'statvfs',lambda _:self.resources):return ram_watch.sample('/authored/avd','/authored/workspace',{'oom':0,'oom_kill':0,'oom_group_kill':0})
    def test_exact_sampled_limit_inclusive(self):
        self.current=ram_watch.ALLOCATION_LIMIT;self.assertEqual(self.sample()['AVD_allocated_bytes'],self.current)
    def test_one_block_above_budget_refused(self):
        self.current=ram_watch.ALLOCATION_LIMIT+4096
        with self.assertRaises(RuntimeError):self.sample()
    def test_OOM_change_refused(self):
        self.events['oom']=1
        with self.assertRaises(RuntimeError):self.sample()
    def test_15GiB_boundary_refused(self):
        self.baseline=15*1024**3
        with self.assertRaises(RuntimeError):self.sample()
    def test_floor_refused(self):
        self.resources.f_bavail=127*1024**2
        with self.assertRaises(RuntimeError):self.sample()
    def test_observed_gap_is_measured_not_claimed_exact(self):
        with patch.object(ram_watch.Path,'read_text',return_value='oom 0\noom_kill 0\noom_group_kill 0\n'):watch=ram_watch.RamWatch('/authored/avd','/authored/workspace')
        values=[{'clock_monotonic_ns':1},{'clock_monotonic_ns':700000001}]
        with patch.object(ram_watch,'sample',side_effect=values):watch.observe();watch.observe()
        self.assertEqual(watch.max_gap_ns,700000000);self.assertEqual(watch.count,2)


if __name__=='__main__':unittest.main()
