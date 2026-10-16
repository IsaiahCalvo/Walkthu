"""Authored opaque-file/checkpoint controls; no public sensor/label input."""
import hashlib
import resource
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import completion


class CompletionCheckpoints(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.folder = Path(self.temporary.name)
        self.metadata = {'methods':{}}
        for name in completion.FILENAMES:
            (self.folder/name).write_bytes(b'opaque authored bytes, not valid JSON\n')
        for name in completion.original.METHODS:
            path = self.folder/(name+'.jsonl')
            self.metadata['methods'][name] = {'file_bytes':path.stat().st_size,'sha256':completion.original.sha(path)}
        self.metadata['evaluation_slot_sha256'] = completion.original.sha(self.folder/'evaluation-slots.jsonl')

    def tearDown(self):
        self.temporary.cleanup()

    def test_actual_child_os_caps(self):
        self.assertEqual(resource.getrlimit(resource.RLIMIT_FSIZE),(32*1024*1024,32*1024*1024))
        self.assertEqual(resource.getrlimit(resource.RLIMIT_CORE),(0,0))

    def test_reuse_requires_all_four_hashes(self):
        self.assertEqual(completion.completed_files(self.folder,self.metadata),sum(path.stat().st_size for path in self.folder.iterdir()))

    def test_changed_completed_bytes_rejected(self):
        (self.folder/'timebin50.jsonl').write_bytes(b'changed')
        with self.assertRaises(ValueError):
            completion.completed_files(self.folder,self.metadata)

    def test_same_length_changed_completed_hash_rejected(self):
        path = self.folder/'retained20.jsonl'
        path.write_bytes(b'x'*path.stat().st_size)
        with self.assertRaises(ValueError):
            completion.completed_files(self.folder,self.metadata)

    def test_missing_completed_file_rejected(self):
        (self.folder/'original50.jsonl').unlink()
        with self.assertRaises(ValueError):
            completion.completed_files(self.folder,self.metadata)

    def test_extra_completed_file_rejected(self):
        (self.folder/'unexpected').write_bytes(b'')
        with self.assertRaises(ValueError):
            completion.completed_files(self.folder,self.metadata)

    def test_completed_symlink_rejected(self):
        path = self.folder/'retained20.jsonl'; path.unlink(); path.symlink_to(self.folder/'timebin50.jsonl')
        with self.assertRaises(ValueError):
            completion.completed_files(self.folder,self.metadata)

    def test_partial_is_opaque_not_parsed_or_admitted(self):
        identities = completion.partial_identity(self.folder)
        self.assertEqual(set(identities),set(completion.FILENAMES))
        for name, identity in identities.items():
            self.assertEqual(identity,{'bytes':(self.folder/name).stat().st_size,
                                      'sha256':hashlib.sha256((self.folder/name).read_bytes()).hexdigest()})

    def test_combined_history_completion_cap_rejects(self):
        with patch.object(completion.original,'capacity',side_effect=[300*1024*1024,213*1024*1024]):
            with self.assertRaises(ValueError):
                completion.all_capacity()

    def test_combined_cap_boundary_unchanged(self):
        with patch.object(completion.original,'capacity',side_effect=[256*1024*1024,256*1024*1024]):
            self.assertEqual(completion.all_capacity()['combined_bytes'],completion.COMBINED_CAP)


if __name__ == '__main__':
    unittest.main()
