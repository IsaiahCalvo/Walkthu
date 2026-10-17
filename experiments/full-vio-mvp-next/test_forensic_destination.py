import ast,hashlib,json,pathlib,tempfile,unittest,uuid
from forensic_destination import new_tmp_destination,require_full_forecast,FULL_TMP_FORECAST,MIB
HERE=pathlib.Path(__file__).resolve().parent
class Controls(unittest.TestCase):
 def test_exact_inverse_keeps_old_namespace_fence_inventory_and_copy_bodies(self):
  d=json.loads((HERE/'forensic-derivation.json').read_bytes());s=(HERE/'quarantine_avd_tmp.py').read_text();self.assertEqual(hashlib.sha256(s.encode()).hexdigest(),d['derived_sha256']);ast.parse(s)
  for e in reversed(d['edits']):s=s.replace(e['after'],e['before'])
  self.assertEqual(hashlib.sha256(s.encode()).hexdigest(),d['original_sha256']);self.assertEqual(s,pathlib.Path(d['original_path']).read_text());self.assertTrue(d['source_inventory_sparse_copy_hashes_namespace_fence_and_allocation_limit_unchanged'])
 def test_new_destination_is_direct_child_of_tmp_and_owned_namespace(self):
  p=pathlib.Path('/tmp')/('walkthu-full-vio-guest-forensics-'+uuid.uuid4().hex);self.assertEqual(new_tmp_destination(p),p);self.assertFalse(p.exists())
 def test_existing_destination_is_never_reused(self):
  p=pathlib.Path('/tmp')/('walkthu-full-vio-guest-forensics-'+uuid.uuid4().hex);p.mkdir()
  try:
   with self.assertRaises(ValueError):new_tmp_destination(p)
  finally:p.rmdir()
 def test_foreign_workspace_parent_nested_path_and_parent_traversal_rejected(self):
  name='walkthu-full-vio-guest-forensics-'+'a'*32
  for p in ['/workspace/'+name,'/tmp/foreign/'+name,'/tmp/'+name+'/../'+name,'/tmp/foreign','relative/'+name]:
   with self.assertRaises(ValueError):new_tmp_destination(p)
 def test_dangling_destination_symlink_is_rejected(self):
  p=pathlib.Path('/tmp')/('walkthu-full-vio-guest-forensics-'+uuid.uuid4().hex)
  p.symlink_to('/tmp/nonexistent-authored-forensic-destination')
  try:
   with self.assertRaises(ValueError):new_tmp_destination(p)
  finally:p.unlink()
 def test_full_clone_growth_logs512floor_is_required(self):
  self.assertEqual(FULL_TMP_FORECAST,1532596224)
  self.assertTrue(require_full_forecast(FULL_TMP_FORECAST,128*MIB)['full_copy_preserved'])
  with self.assertRaises(ValueError):require_full_forecast(FULL_TMP_FORECAST-1,128*MIB)
 def test_workspace_floor_cannot_be_borrowed_from_tmp(self):
  with self.assertRaises(ValueError):require_full_forecast(2*FULL_TMP_FORECAST,128*MIB-1)
 def test_unknown_or_boolean_storage_is_not_capacity(self):
  for a,b in [(None,128*MIB),(True,128*MIB),(FULL_TMP_FORECAST,float('inf'))]:
   with self.assertRaises(ValueError):require_full_forecast(a,b)
if __name__=='__main__':unittest.main(verbosity=2)
