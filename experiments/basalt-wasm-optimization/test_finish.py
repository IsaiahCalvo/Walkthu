# SPDX-License-Identifier: MIT
import hashlib, tempfile, unittest
from pathlib import Path
from finish import admit_dependencies

class DependencyIdentity(unittest.TestCase):
    def test_dot_alias_requires_exact_frozen_bytes(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)/'header.h'; path.write_bytes(b'original')
            frozen = {str(path): hashlib.sha256(b'original').hexdigest()}
            self.assertEqual(admit_dependencies([directory+'/./header.h'], frozen),
                             {'entries': 1, 'lexical_aliases': 1, 'unknown': 0})
            path.write_bytes(b'changed')
            with self.assertRaisesRegex(ValueError, 'Unknown or changed'): admit_dependencies([directory+'/./header.h'], frozen)

    def test_existing_unfrozen_neighbor_is_not_admitted(self):
        with tempfile.TemporaryDirectory() as directory:
            known = Path(directory)/'known'; other = Path(directory)/'other'
            known.write_bytes(b'same'); other.write_bytes(b'same')
            with self.assertRaisesRegex(ValueError, 'Unknown or changed'):
                admit_dependencies([str(other)], {str(known): hashlib.sha256(b'same').hexdigest()})

    def test_conflicting_frozen_aliases_fail(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)/'header.h'; path.write_bytes(b'original')
            with self.assertRaisesRegex(ValueError, 'Conflicting frozen'):
                admit_dependencies([str(path)], {str(path): 'a'*64, directory+'/./header.h': 'b'*64})
