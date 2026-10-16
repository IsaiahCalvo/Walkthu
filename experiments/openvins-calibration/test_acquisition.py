"""Authored source/extraction guards only; no dataset, build, package network or native estimator."""
import hashlib
import io
import pathlib
import tarfile
import tempfile
import unittest
from acquire_source import safe_path,validate_body
from acquire_dependencies import extract_members

class AcquisitionGuards(unittest.TestCase):
    def test_actual_git_object_hash_and_body_length_both_required(self):
        data=b'authored source\n';row={'path':'src/a.cpp','bytes':len(data),'git_blob_sha1':hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()}
        self.assertEqual(validate_body(row,data),hashlib.sha256(data).hexdigest())
        with self.assertRaises(ValueError):validate_body(row,data+b'!')
        with self.assertRaises(ValueError):validate_body(row,b'A'+data[1:])

    def test_source_path_cannot_escape_or_follow_outside_symlink(self):
        with tempfile.TemporaryDirectory()as t:
            root=pathlib.Path(t)/'source';root.mkdir();(root/'escape').symlink_to('/tmp',target_is_directory=True)
            for p in ['../bad','/tmp/bad','escape/bad']:
                with self.assertRaises(ValueError):safe_path(root,p)

    def archive(self,name,body=b'abc',link=None):
        stream=io.BytesIO()
        with tarfile.open(fileobj=stream,mode='w')as tar:
            entry=tarfile.TarInfo(name)
            if link is not None:entry.type=tarfile.SYMTYPE;entry.linkname=link;tar.addfile(entry)
            else:entry.size=len(body);tar.addfile(entry,io.BytesIO(body))
        stream.seek(0);return tarfile.open(fileobj=stream,mode='r:')

    def test_global_cap_checked_before_a_new_member_is_written(self):
        with tempfile.TemporaryDirectory()as t:
            root=pathlib.Path(t);state={'regular_bytes':4}
            with self.archive('first',b'abc')as archive:extract_members(archive,root,state,7)
            self.assertEqual((root/'first').read_bytes(),b'abc')
            with self.archive('over-budget',b'x')as archive:
                with self.assertRaises(ValueError):extract_members(archive,root,state,7)
            self.assertFalse((root/'over-budget').exists())

    def test_traversal_absolute_and_escaping_links_are_rejected(self):
        with tempfile.TemporaryDirectory()as t:
            root=pathlib.Path(t)
            for name,link in [('../bad',None),('/bad',None),('bad','/tmp/escape'),('bad','../../escape')]:
                with self.archive(name,link=link)as archive:
                    with self.assertRaises(ValueError):extract_members(archive,root,{'regular_bytes':0},100)

    def test_no_differing_shared_file_overwrite_and_internal_link_allowed(self):
        with tempfile.TemporaryDirectory()as t:
            root=pathlib.Path(t);state={'regular_bytes':0}
            with self.archive('header',b'a')as archive:extract_members(archive,root,state,100)
            with self.archive('header',b'b')as archive:
                with self.assertRaises(ValueError):extract_members(archive,root,state,100)
            self.assertEqual((root/'header').read_bytes(),b'a')
            with self.archive('alias',link='header')as archive:extract_members(archive,root,state,100)
            self.assertEqual((root/'alias').read_bytes(),b'a')

if __name__=='__main__':unittest.main()
