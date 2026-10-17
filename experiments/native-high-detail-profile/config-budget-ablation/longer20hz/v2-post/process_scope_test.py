"""MIT. Eight authored source controls; no scientific rows, Node or WASM."""
from pathlib import Path
import tempfile,unittest
from unittest.mock import patch
from process_scope import census,groups,groups_safe,OwnershipUnknown

class ScopeTests(unittest.TestCase):
 def setUp(self):self.tmp=tempfile.TemporaryDirectory();self.p=Path(self.tmp.name)
 def tearDown(self):self.tmp.cleanup()
 def row(self,pid,ppid,start,rss=2):
  p=self.p/str(pid);p.mkdir(exist_ok=True);v=['S',str(ppid)]+['0']*17+[str(start),'0',str(rss)];(p/'stat').write_text(str(pid)+' (authored name) '+' '.join(v))
 def test_unsupported_children_falls_back_to_full_grandchild_closure(self):
  self.row(10,1,100);self.row(11,10,101);self.row(12,11,102);self.row(90,1,900,50)
  v=census(10,{},self.p,4096);self.assertEqual(v['bytes'],6*4096);self.assertEqual(v['ownedProcessCount'],3);self.assertTrue(v['childrenInterface'].startswith('unsupported'))
 def test_retained_start_identity_accounts_adopted_descendant(self):
  self.row(10,1,100);self.row(11,1,101,3);v=census(10,{10:100,11:101},self.p,4096);self.assertEqual(v['bytes'],5*4096)
 def test_pid_reuse_does_not_inherit_ownership(self):
  self.row(10,1,100);self.row(11,1,999,30);self.assertEqual(census(10,{11:101},self.p,4096)['ownedProcessCount'],1)
 def test_incomplete_scan_fails_unknown(self):
  self.row(10,1,100);self.row(11,10,101);(self.p/'11'/'stat').write_text('malformed')
  with self.assertRaises(OwnershipUnknown):census(10,{},self.p)
  with patch('process_scope.record',side_effect=PermissionError()):
   with self.assertRaises(OwnershipUnknown):census(10,{},self.p)
 def test_root_missing_or_reused_fails_unknown(self):
  with self.assertRaises(OwnershipUnknown):census(10,{},self.p)
  self.row(10,1,100)
  with self.assertRaises(OwnershipUnknown):census(10,{10:99},self.p)
 def test_all_launched_groups_checked_even_after_child_is_none(self):
  calls=[]
  def gone(pg,sig):calls.append(pg);raise ProcessLookupError()
  child=None;v=groups([11,22],gone);self.assertIsNone(child);self.assertEqual(calls,[11,22]);self.assertTrue(groups_safe(v));self.assertTrue(v['allGroupsAbsent'])
 def test_active_or_unknown_group_is_not_absent(self):
  self.assertFalse(groups_safe(groups([11],lambda pg,sig:None)))
  def denied(pg,sig):raise PermissionError()
  v=groups([11],denied);self.assertIsNone(v['proofs'][0]['absent']);self.assertFalse(groups_safe(v))
 def test_no_launch_is_explicit_without_fabricated_absence(self):
  v=groups([]);self.assertTrue(v['noGroupsLaunched']);self.assertIsNone(v['allGroupsAbsent']);self.assertTrue(groups_safe(v))
if __name__=='__main__':unittest.main()
