"""Small authored ordinary-output ownership controls; never starts Next/browser."""
import importlib.util,os,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
H=Path(__file__).resolve().parents[1]/'browser-gauge-actual-viewer/harness-v10'
spec=importlib.util.spec_from_file_location('ordinary_layout',H/'layout-guard.py');layout=importlib.util.module_from_spec(spec);spec.loader.exec_module(layout)
class Ordinary(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory(prefix='walkthu-ordinary-control-',dir='/tmp');self.root=Path(self.temp.name);self.output=self.root/'apps/web/.next';self.output.mkdir(parents=True)
  self.plan={'schema':'walkthu-h10-ordinary-next-layout/v1','sourceRoot':str(self.root),'logical':str(self.output),'physical':str(self.output),'sourceIdentity':layout.identity(self.root),'appIdentity':layout.identity(self.output.parent),'targetIdentity':layout.identity(self.output)}
 def tearDown(self):self.temp.cleanup()
 def test_empty_then_actual_bytes(self):
  self.assertEqual(layout.verify_layout(self.plan,True),self.output);(self.output/'generated').write_bytes(b'ordinary');self.assertEqual(layout.output_bytes(self.plan),8)
  with self.assertRaises(AssertionError):layout.verify_layout(self.plan,True)
 def test_output_inode_replacement(self):
  self.output.rename(self.output.with_name('retained'));self.output.mkdir()
  with self.assertRaises(AssertionError):layout.verify_layout(self.plan)
 def test_external_symlink_even_with_target_identity(self):
  outside=self.root/'outside';outside.mkdir();self.output.rmdir();self.output.symlink_to(outside,target_is_directory=True);plan={**self.plan,'targetIdentity':layout.identity(outside)}
  with self.assertRaises(AssertionError):layout.verify_layout(plan)
 def test_ancestor_alias(self):
  web=self.output.parent;web.rename(web.with_name('retained-web'));web.symlink_to(web.with_name('retained-web'),target_is_directory=True)
  with self.assertRaises(AssertionError):layout.verify_layout(self.plan)
 def test_internal_alias_or_shared_body_or_special_file(self):
  p=self.output/'generated';p.symlink_to(self.root/'outside')
  with self.assertRaises(AssertionError):layout.output_bytes(self.plan)
  p.unlink();p.write_bytes(b'a');os.link(p,self.root/'shared')
  with self.assertRaises(AssertionError):layout.output_bytes(self.plan)
  p.unlink();os.mkfifo(p)
  with self.assertRaises(AssertionError):layout.output_bytes(self.plan)
 def test_only_live_listed_turbopack_sst_deletion_is_tolerated(self):
  target=self.output/'dev/cache/turbopack/v16.2.10/00000030.sst';target.parent.mkdir(parents=True);original=Path.lstat
  def disappear(path,*args,**kwargs):
   if path==target:path.unlink()
   return original(path,*args,**kwargs)
  for live in [False,True]:
   target.write_bytes(b'generated cache')
   with patch.object(Path,'lstat',disappear):
    if live:self.assertEqual(layout.output_bytes(self.plan,live_cache=True),0)
    else:
     with self.assertRaises(FileNotFoundError):layout.output_bytes(self.plan)
 def test_noncache_deleted_file_still_refuses_live_accounting(self):
  target=self.output/'source-looking.sst';target.write_bytes(b'ordinary');original=Path.lstat
  def disappear(path,*args,**kwargs):
   if path==target:path.unlink()
   return original(path,*args,**kwargs)
  with patch.object(Path,'lstat',disappear),self.assertRaises(FileNotFoundError):layout.output_bytes(self.plan,live_cache=True)
 def test_unknown_identity_bridge_and_path_refused(self):
  for update in [{'sourceIdentity':None},{'appIdentity':None},{'targetIdentity':None},{'dependencyBridge':{}},{'physical':str(self.root/'wrong')}]:
   with self.subTest(update=update),self.assertRaises(AssertionError):layout.verify_layout({**self.plan,**update})
if __name__=='__main__':unittest.main()
