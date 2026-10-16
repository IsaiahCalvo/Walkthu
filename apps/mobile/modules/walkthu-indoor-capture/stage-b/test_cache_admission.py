"""Only authored temp trees, never official artifacts or live Gradle cache."""
import pathlib,tempfile,unittest
from cache_admission import capture,verify,inventory,admit_sdk_metadata

class CacheAdmission(unittest.TestCase):
 def test_exact_identity_including_empty_directories(self):
  with tempfile.TemporaryDirectory() as temporary:
   root=pathlib.Path(temporary);(root/'empty').mkdir();(root/'bytes').write_bytes(b'original')
   expected=capture(root);self.assertEqual(verify(expected),expected);self.assertEqual(expected['file_bytes'],8)
   metadata=inventory(root);self.assertEqual(metadata['entry_count'],2);self.assertEqual(metadata['file_bytes'],8);self.assertTrue(all(row['sha256'] is None for row in metadata['entries']))
   (root/'empty').rmdir()
   with self.assertRaises(ValueError):verify(expected)
 def test_changed_added_missing_bytes_reject(self):
  for change in ['changed','added','missing']:
   with self.subTest(change=change),tempfile.TemporaryDirectory() as temporary:
    root=pathlib.Path(temporary);path=root/'bytes';path.write_bytes(b'original');expected=capture(root)
    if change=='changed':path.write_bytes(b'modified')
    elif change=='added':(root/'extra').write_bytes(b'new')
    else:path.unlink()
    with self.assertRaises(ValueError):verify(expected)
 def test_links_require_exact_explicit_admission(self):
  with tempfile.TemporaryDirectory() as temporary:
   root=pathlib.Path(temporary);(root/'link').symlink_to('/authored-not-read')
   with self.assertRaises(ValueError):capture(root)
   expected=capture(root,allowed_links={'link':'/authored-not-read'});self.assertEqual(verify(expected),expected)
   (root/'link').unlink();(root/'link').symlink_to('/other-not-read')
   with self.assertRaises(ValueError):verify(expected)
 def test_sdk_only_exact_resolver_additions_admitted(self):
  original=[{'path':'sdk/original-tool','bytes':1,'sha256':'original'}]
  approved={path:{'path':path,'bytes':2,'sha256':'authored-metadata'} for path in ['.knownPackages','platforms/android-36/package.xml','build-tools/36.0.0/package.xml']}
  after=original+list(approved.values())
  self.assertEqual(admit_sdk_metadata(original,after,after,approved)['approved_resolver_record_count'],3)
  for actual in [after[1:],after+[{'path':'unknown','bytes':1,'sha256':'extra'}],[dict(original[0],sha256='changed')]+after[1:],after+[after[0]]]:
   with self.subTest(actual=actual),self.assertRaises(ValueError):admit_sdk_metadata(original,after,actual,approved)
  with self.assertRaises(ValueError):admit_sdk_metadata(original,after,after,{})
  with self.assertRaises(ValueError):admit_sdk_metadata(original,original,after,approved)
 def test_count_and_byte_caps_fail(self):
  with tempfile.TemporaryDirectory() as temporary:
   root=pathlib.Path(temporary);(root/'bytes').write_bytes(b'12345')
   with self.assertRaises(ValueError):capture(root,max_entries=0)
   with self.assertRaises(ValueError):capture(root,max_bytes=4)

if __name__=='__main__':unittest.main()
