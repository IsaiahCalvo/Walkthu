"""Authored donor-selection controls; external lease required before invocation."""
import ast
import hashlib
from pathlib import Path
import tempfile
import unittest

SOURCE = Path(__file__).with_name('forecast-final-inputs.py')


def hashes(path):
    body = Path(path).read_bytes()
    return hashlib.sha256(body).hexdigest(), hashlib.sha1(
        ('blob ' + str(len(body)) + '\0').encode() + body).hexdigest()


class Decisions(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='walkthu-final-source-decisions-')
        self.base = Path(self.temp.name)
        self.relative = 'apps/web/src/authored.ts'
        self.original = self.base / 'canonical' / self.relative
        self.original.parent.mkdir(parents=True)
        self.original.write_bytes(b'authored exact source\n')
        self.expected, self.blob = hashes(self.original)
        self.intended = {'mode': '100644', 'kind': 'blob', 'blob': self.blob}
        self.donors = []
        for name in ('first', 'second'):
            root = self.base / name
            candidate = root / self.relative
            candidate.parent.mkdir(parents=True)
            candidate.write_bytes(self.original.read_bytes())
            self.donors.append({'root': root, 'tree': {self.relative: dict(self.intended)}})
        self.calls = []

        def traced_hashes(path):
            self.calls.append(path)
            return hashes(path)

        parsed = ast.parse(SOURCE.read_text())
        selected = ast.Module(body=[node for node in parsed.body if isinstance(node, ast.FunctionDef)
                                   and node.name in ('choose_source', 'immutable_source')], type_ignores=[])
        self.ns = {'Path': Path, 'source_hashes': traced_hashes}
        exec(compile(selected, str(SOURCE), 'exec'), self.ns)

    def tearDown(self):
        self.temp.cleanup()

    def choose(self, relative=None):
        return self.ns['choose_source'](relative or self.relative, self.intended, self.original,
                                         self.expected, self.blob, self.donors)

    def test_ordered_first_exact_donor_wins(self):
        self.assertEqual(self.choose(), (self.donors[0]['root'] / self.relative, str(self.donors[0]['root'])))
        self.assertEqual(len(self.calls), 1)

    def test_modified_body_skips_to_second_donor(self):
        (self.donors[0]['root'] / self.relative).write_bytes(b'modified fixture\n')
        self.assertEqual(self.choose()[1], str(self.donors[1]['root']))

    def test_different_declared_git_blob_is_not_read(self):
        self.donors[0]['tree'][self.relative]['blob'] = 'authored-different-blob'
        self.assertEqual(self.choose()[1], str(self.donors[1]['root']))
        self.assertEqual(self.calls, [self.donors[1]['root'] / self.relative])

    def test_symlink_candidate_is_not_followed(self):
        candidate = self.donors[0]['root'] / self.relative
        candidate.unlink()
        candidate.symlink_to(self.original)
        self.assertEqual(self.choose()[1], str(self.donors[1]['root']))
        self.assertEqual(self.calls, [self.donors[1]['root'] / self.relative])
        # A regular leaf behind a symlinked parent is also not an ordinary
        # donor path; do not follow that alias into another owner's source.
        candidate.unlink()
        directory = candidate.parent
        directory.rmdir()
        directory.symlink_to(self.original.parent, target_is_directory=True)
        self.calls.clear()
        self.assertEqual(self.choose()[1], str(self.donors[1]['root']))
        self.assertEqual(self.calls, [self.donors[1]['root'] / self.relative])

    def test_wrong_executable_mode_is_skipped(self):
        (self.donors[0]['root'] / self.relative).chmod(0o755)
        self.assertEqual(self.choose()[1], str(self.donors[1]['root']))

    def test_all_missing_candidates_copy_canonical(self):
        for donor in self.donors:
            (donor['root'] / self.relative).unlink()
        self.assertEqual(self.choose(), (self.original, None))

    def test_mutable_output_paths_always_copy(self):
        for relative in ('apps/web/.next/output.js', 'node_modules/vendor/index.js',
                         'packages/shared/dist/index.js', 'cache/result', 'apps/web/file.tsbuildinfo'):
            self.assertEqual(self.choose(relative), (self.original, None))
        self.assertEqual(self.calls, [])

    def test_matching_raw_hash_alone_does_not_override_git_blob(self):
        self.ns['source_hashes'] = lambda _path: (self.expected, 'authored-wrong-blob')
        self.assertEqual(self.choose(), (self.original, None))


if __name__ == '__main__':
    unittest.main()
