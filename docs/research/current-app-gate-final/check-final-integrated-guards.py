"""Tiny authored controls of the exact new runner's AST-extracted guard.

Does not launch CLI, npm, Next, source materialization, or a physical estimator.
An external admitted owner must bound this command and pin this runner first.
"""
import ast
import hashlib
import json
from pathlib import Path
import shutil
import stat
import tempfile
import time
import unittest

RUNNER = Path(__file__).with_name('run-final-integrated.py')


class GitStub:
    @staticmethod
    def check_output(argv, **_kwargs):
        if argv == ['git', 'rev-parse', 'HEAD']:
            return 'authored-head\n'
        if argv == ['git', 'status', '--porcelain', '--untracked-files=all']:
            return ''
        raise AssertionError(argv)


def meta(path):
    value = path.stat()
    return {k: getattr(value, k) for k in
            ('st_dev', 'st_ino', 'st_size', 'st_mtime_ns', 'st_ctime_ns', 'st_nlink')}


class GuardControls(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='walkthu-final-guard-authored-')
        base = Path(self.temp.name)
        root = base / 'root'
        canonical = base / 'canonical'
        root.mkdir()
        canonical.mkdir()
        (root / 'apps/web').mkdir(parents=True)
        output = base / 'output'
        output.mkdir()
        (root / 'apps/web/.next').symlink_to(output)
        (canonical / 'input').write_bytes(b'authored source\n')
        shutil.copy2(canonical / 'input', root / 'input')
        original = base / 'installed-original'
        original.write_bytes(b'authored installed\n')
        (root / 'node_modules').mkdir()
        target = root / 'node_modules/installed'
        target.hardlink_to(original)
        alias = root / 'node_modules/alias'
        alias.symlink_to(target)
        self.calls = []

        def sha(path):
            self.calls.append(str(path))
            return hashlib.sha256(Path(path).read_bytes()).hexdigest()

        expected = sha(canonical / 'input')
        source = base / 'source.json'
        source.write_text(json.dumps([{'relative': 'input', 'selected': str(canonical / 'input'),
                                      'sha256': expected, 'targetStat': meta(root / 'input'),
                                      'canonicalStat': meta(canonical / 'input'),
                                      'selectedStat': meta(canonical / 'input')}]))
        deps = base / 'deps.json'
        deps.write_text(json.dumps({'files': [{'source': str(original), 'target': str(target),
                                             'sha256': sha(original), 'sourceStat': meta(original),
                                             'targetStat': meta(target)}],
                                   'aliases': {str(alias): str(target)}}))
        planfile = base / 'plan.json'
        planfile.write_bytes(b'authored pinned plan\n')
        p = {'pins': [], 'prior_outputs': [], 'canonical_root': str(canonical),
             'source_head': 'authored-head', 'label': 'authored-control',
             'source_manifest': {'path': str(source), 'sha256': sha(source)},
             'dependencies': {'path': str(deps), 'sha256': sha(deps)}}
        tree = ast.parse(RUNNER.read_text())
        selected = ast.Module(body=[node for node in tree.body
                                   if isinstance(node, ast.FunctionDef) and node.name == 'guard'], type_ignores=[])
        args = type('Args', (), {'plan': planfile})()
        self.ns = {'Path': Path, 'stat': stat, 'time': time, 'json': json, 'subprocess': GitStub,
                   'p': p, 'a': args, 'raw': planfile.read_bytes(), 'root': root,
                   'next_output': output, 'sha': sha}
        exec(compile(selected, str(RUNNER), 'exec'), self.ns)
        self.root, self.canonical, self.original, self.target = root, canonical, original, target
        self.alias, self.planfile, self.source, self.deps = alias, planfile, source, deps
        self.calls.clear()

    def tearDown(self):
        self.temp.cleanup()

    def guard(self):
        return self.ns['guard'](time.monotonic() + 5)

    def test_complete_shared_inode_fixture_and_once_per_inode_hashing(self):
        result = self.guard()
        self.assertEqual(result, {'unique_inodes_hashed': 5, 'source_paths': 1,
                                  'installed_paths': 1, 'aliases': 1})
        self.assertEqual(sum(path in (str(self.original), str(self.target)) for path in self.calls), 1)

    def test_changed_canonical_body_refuses(self):
        (self.canonical / 'input').write_bytes(b'changed\n')
        with self.assertRaises(AssertionError):
            self.guard()

    def test_same_body_replaced_dependency_inode_refuses(self):
        self.target.unlink()
        self.target.write_bytes(self.original.read_bytes())
        with self.assertRaises(AssertionError):
            self.guard()

    def test_changed_plan_refuses(self):
        self.planfile.write_bytes(b'changed')
        with self.assertRaises(AssertionError):
            self.guard()

    def test_changed_manifest_refuses(self):
        self.source.write_text('[]')
        with self.assertRaises(AssertionError):
            self.guard()

    def test_external_alias_refuses(self):
        self.alias.unlink()
        self.alias.symlink_to(self.original)
        # Even if an attacker updates the expected alias target, root confinement holds.
        data = json.loads(self.deps.read_text())
        data['aliases'][str(self.alias)] = str(self.original)
        self.deps.write_text(json.dumps(data))
        self.ns['p']['dependencies']['sha256'] = hashlib.sha256(self.deps.read_bytes()).hexdigest()
        with self.assertRaises(AssertionError):
            self.guard()

    def test_deadline_refuses_before_body_read(self):
        with self.assertRaises(AssertionError):
            self.ns['guard'](time.monotonic() - 1)
        self.assertEqual(self.calls, [])


if __name__ == '__main__':
    unittest.main()
