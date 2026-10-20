"""Tiny Git/source and fresh artifact-path policy fixtures; no application runs."""
import importlib.util,os,subprocess,sys,tempfile,unittest,uuid
from pathlib import Path
H=Path(__file__).resolve().parents[1]/'browser-gauge-actual-viewer/harness-v10';sys.path.insert(0,str(H));spec=importlib.util.spec_from_file_location('current_freeze',H/'freeze.py');freeze=importlib.util.module_from_spec(spec);spec.loader.exec_module(freeze)
class Current(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory(prefix='walkthu-h10-current-control-',dir='/tmp');self.root=Path(self.temp.name)
  for name in[*freeze.APPROVED_TEST_DELTAS,'apps/web/src/runtime.ts']:
   p=self.root/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_text('authored original\n')
  self.command('init','-q');self.commit();self.base=self.command('rev-parse','HEAD')
 def command(self,*args):return subprocess.check_output(['git','-c','user.name=Fixture','-c','user.email=fixture@example.invalid',*args],cwd=self.root,text=True,stderr=subprocess.DEVNULL).strip()
 def commit(self):self.command('add','.');self.command('commit','-qm','authored fixture')
 def delta(self):
  for name in freeze.APPROVED_TEST_DELTAS:(self.root/name).write_text('authored strengthened test fixture\n')
  self.commit();return[{'path':name,'fromBlob':self.command('rev-parse',self.base+':'+name),'toBlob':self.command('rev-parse','HEAD:'+name)}for name in sorted(freeze.APPROVED_TEST_DELTAS)]
 def tearDown(self):self.temp.cleanup()
 def test_explicit_reviewed_runtime_selection_preserves_legacy_default(self):
  old='69b85d2423c2402f2d0e54e53f5bef0f7d39ba50';new='a148f9fdde0d6e705a546faab4c039c718ac40fe'
  self.assertEqual(freeze.product_runtime({},True),(old,freeze.PRODUCT_RUNTIMES[old]))
  self.assertEqual(freeze.product_runtime({'productRuntimeBase':new},True),(new,freeze.PRODUCT_RUNTIMES[new]))
  with self.assertRaises(AssertionError):freeze.product_runtime({'productRuntimeBase':new},False)
  with self.assertRaises(AssertionError):freeze.product_runtime({'productRuntimeBase':'unreviewed'},True)
 def test_same_source_or_exact_two_fixture_blobs_accepted(self):
  self.assertEqual(freeze.verify_ordinary_product(self.root,self.base,{}),[]);rows=self.delta();self.assertEqual(freeze.verify_ordinary_product(self.root,self.base,{'sourceDeltaPins':rows}),rows)
 def test_changed_runtime_is_refused(self):
  rows=self.delta();(self.root/'apps/web/src/runtime.ts').write_text('runtime change\n');self.commit()
  with self.assertRaises(AssertionError):freeze.verify_ordinary_product(self.root,self.base,{'sourceDeltaPins':rows})
 def test_unknown_or_wrong_test_delta_blob_refused(self):
  rows=self.delta();rows[0]['toBlob']='incorrect'
  with self.assertRaises(AssertionError):freeze.verify_ordinary_product(self.root,self.base,{'sourceDeltaPins':rows})
  with self.assertRaises(AssertionError):freeze.verify_ordinary_product(self.root,self.base,{})
 def test_only_fresh_direct_owned_tmp_or_shm_paths_accepted(self):
  for parent in[Path('/tmp'),Path('/dev/shm')]:
   p=parent/('walkthu-h10-control-'+uuid.uuid4().hex);self.assertEqual(freeze.ordinary_artifact_path(p),p);p.mkdir()
   try:
    with self.assertRaises(AssertionError):freeze.ordinary_artifact_path(p)
   finally:p.rmdir()
   p.symlink_to(self.root,target_is_directory=True)
   try:
    with self.assertRaises(AssertionError):freeze.ordinary_artifact_path(p)
   finally:p.unlink()
  with self.assertRaises(AssertionError):freeze.ordinary_artifact_path(Path('/workspace/walkthu-h10-refuse'))
if __name__=='__main__':unittest.main()
