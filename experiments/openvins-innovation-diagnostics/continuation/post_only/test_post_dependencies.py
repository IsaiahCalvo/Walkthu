"""Real emitted Make fixtures and strict unknown/alias controls; unrun source."""
import collections
import hashlib
import json
from pathlib import Path
import tempfile
import time
import unittest

from post_contract import prerequisites, audit_dependencies

HERE = Path(__file__).resolve().parent


class ActualDependencyFixtures(unittest.TestCase):
    def test_all_five_real_records_keep_every_repeated_prerequisite(self):
        manifest = json.loads((HERE/'fixtures/manifest.json').read_bytes())
        for row in manifest:
            with self.subTest(action=row['action']):
                raw = (HERE/'fixtures'/row['filename']).read_bytes()
                self.assertEqual(hashlib.sha256(raw).hexdigest(), row['sha256'])
                parsed = prerequisites(raw.decode(), row['output'])
                counter = collections.Counter(parsed)
                self.assertEqual(len(parsed), row['occurrences'])
                self.assertEqual(len(counter), row['unique_raw_paths'])
                self.assertEqual({key:n for key,n in counter.items() if n>1}, row['repeats'])

    def test_repeated_prerequisite_is_valid_but_multiple_output_rules_are_not(self):
        self.assertEqual(prerequisites('/out: /a /a\n/a:\n','/out'), ['/a','/a'])
        for text in ('/out: /a\n/out: /b\n', '/out: /a\n/extra: /b\n', '/wrong: /a\n', '/out:\n', 'invalid'):
            with self.subTest(text=text), self.assertRaises(ValueError): prerequisites(text, '/out')

    def test_unlisted_compile_header_cannot_use_runtime_namespace(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory); header=root/'unlisted.h';header.write_text('authored text only\n')
            dep=root/'out.d';out=root/'out.o';dep.write_text(str(out)+': '+str(header)+'\n')
            action={'name':'compile-updater','output':str(out),'dependency_file':str(dep)}
            with self.assertRaisesRegex(ValueError,'Unadmitted consumed input'):
                audit_dependencies([action], {}, {str(header):'0'*64}, {}, {}, time.monotonic()+1)

    def test_symlink_dotdot_cannot_be_lexically_reinterpreted(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);deep=root/'real/deep';deep.mkdir(parents=True)
            (root/'alias').symlink_to(deep,target_is_directory=True)
            (root/'header.h').write_text('lexical\n');(root/'real/header.h').write_text('actual\n')
            raw=root/'alias/../header.h';out=root/'out.o';dep=root/'out.d';dep.write_text(str(out)+': '+str(raw)+'\n')
            action={'name':'compile-updater','output':str(out),'dependency_file':str(dep)}
            with self.assertRaisesRegex(ValueError,'Lexical normalization changes'):
                audit_dependencies([action], {str(root/'header.h'):'0'*64}, {}, {}, {}, time.monotonic()+1)
