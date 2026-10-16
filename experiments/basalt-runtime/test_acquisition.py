"""Authored archive counterexamples; no sensor/GT dataset access."""
import io
from pathlib import Path
import tarfile
import tempfile
import unittest
from acquire_sources import extract,verify_extraction


class AcquisitionTests(unittest.TestCase):
 def fixture(self,folder,name='safe/a.txt',kind=None,size=None):
  archive=folder/'source.tar'
  with tarfile.open(archive,'w')as out:
   member=tarfile.TarInfo(name)
   if kind:member.type=kind;member.linkname='/outside'
   else:member.size=3
   if size is not None:member.size=size
   out.addfile(member,None if kind else io.BytesIO(b'abc'))
  return archive

 def test_exact_reuse_and_tampered_content_are_distinct(self):
  with tempfile.TemporaryDirectory()as name:
   folder=Path(name);archive=self.fixture(folder);dest=folder/'dest'
   self.assertEqual(extract(archive,dest,'safe')['bytes'],3)
   verify_extraction(archive,dest,'safe')
   (dest/'safe/a.txt').write_bytes(b'bad')
   with self.assertRaises(ValueError):verify_extraction(archive,dest,'safe')

 def test_unsafe_paths_links_devices_and_failed_cleanup(self):
  for path,kind in [('../escape',None),('/absolute',None),('safe/a',tarfile.SYMTYPE),('safe/a',tarfile.LNKTYPE),('safe/a',tarfile.CHRTYPE)]:
   with self.subTest(path=path,kind=kind),tempfile.TemporaryDirectory()as name:
    folder=Path(name);archive=self.fixture(folder,path,kind);dest=folder/'dest'
    with self.assertRaises(ValueError):extract(archive,dest,'safe')
    self.assertFalse(dest.exists());self.assertFalse((folder/'escape').exists())

 def test_existing_destination_is_never_deleted_or_overwritten(self):
  with tempfile.TemporaryDirectory()as name:
   folder=Path(name);archive=self.fixture(folder);dest=folder/'dest';dest.mkdir();sentinel=dest/'keep';sentinel.write_text('keep')
   with self.assertRaises(ValueError):extract(archive,dest,'safe')
   self.assertEqual(sentinel.read_text(),'keep')


if __name__=='__main__':unittest.main()
