"""UNRUN authored ownership/refusal fixtures only; never Next compatibility proof."""
import tempfile,unittest,os,importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location('h10_layout',Path(__file__).with_name('layout-guard.py'));layout=importlib.util.module_from_spec(spec);spec.loader.exec_module(layout)
class Layout(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory(prefix='walkthu-h10-layout-authored-',dir='/dev/shm');self.base=Path(self.temp.name);self.source=self.base/'source';self.logical=self.source/'apps/web/.next';self.logical.parent.mkdir(parents=True);self.namespace=self.base/'owned';self.target=self.namespace/'fresh';self.target.mkdir(parents=True);self.logical.symlink_to(self.target,target_is_directory=True);deps=self.source/'node_modules';deps.mkdir();bridge=self.namespace/'node_modules';bridge.symlink_to(deps,target_is_directory=True)
  self.plan={'schema':'walkthu-h10-owned-next-layout/v2','sourceRoot':str(self.source),'logical':str(self.logical),'physical':str(self.target),'ownedNamespace':str(self.namespace),'rawLinkText':str(self.target),'linkIdentity':layout.identity(self.logical,False),'targetIdentity':layout.identity(self.target),'dependencyBridge':{'path':str(bridge),'raw':str(deps),'target':str(deps),'identity':layout.identity(bridge,False),'targetIdentity':layout.identity(deps)}}
 def tearDown(self):self.temp.cleanup()
 def test_exact_owned_link_empty_admission_and_live_count(self):
  self.assertEqual(layout.verify_layout(self.plan,True),self.target);(self.target/'authored-output').write_bytes(b'authored');self.assertEqual(layout.output_bytes(self.plan),8)
  with self.assertRaises(AssertionError):layout.verify_layout(self.plan,True)
 def test_unknown_identity_or_retargeting_refused(self):
  for key in['linkIdentity','targetIdentity']:
   plan=dict(self.plan);plan[key]=None
   with self.assertRaises(AssertionError):layout.verify_layout(plan)
  outside=self.base/'outside';outside.mkdir();self.logical.unlink();self.logical.symlink_to(outside,target_is_directory=True)
  with self.assertRaises(AssertionError):layout.verify_layout(self.plan)
 def test_lexically_owned_path_through_escaping_parent_refused(self):
  outside=self.base/'outside';outside.mkdir();(outside/'fresh').mkdir();bridge=self.namespace/'bridge';bridge.symlink_to(outside,target_is_directory=True);self.logical.unlink();self.logical.symlink_to(bridge/'fresh',target_is_directory=True);plan={**self.plan,'physical':str(bridge/'fresh'),'rawLinkText':str(bridge/'fresh'),'linkIdentity':layout.identity(self.logical,False),'targetIdentity':layout.identity(bridge/'fresh')}
  with self.assertRaises(AssertionError):layout.verify_layout(plan)
 def test_internal_output_link_and_ordinary_replacement_refused(self):
  (self.target/'escape').symlink_to(self.base/'elsewhere')
  with self.assertRaises(AssertionError):layout.output_bytes(self.plan)
  self.logical.unlink();self.logical.mkdir()
  with self.assertRaises(AssertionError):layout.verify_layout(self.plan)
 def test_sibling_dependency_bridge_is_exact_and_never_an_unchecked_escape(self):
  layout.verify_layout(self.plan,True);bridge=self.namespace/'node_modules';bridge.unlink();outside=self.base/'wrong-dependencies';outside.mkdir();bridge.symlink_to(outside,target_is_directory=True)
  with self.assertRaises(AssertionError):layout.verify_layout(self.plan)
  bridge.unlink();bridge.symlink_to(self.source/'node_modules',target_is_directory=True)
  with self.assertRaises(AssertionError):layout.verify_layout(self.plan)
if __name__=='__main__':unittest.main()
