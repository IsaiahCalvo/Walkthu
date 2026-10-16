"""Copied checkout source must be checked, not a surviving old worktree."""
import hashlib,importlib.util,json,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('walkthu_incremental_support_freeze',HERE/'freeze.py')
f=importlib.util.module_from_spec(spec);spec.loader.exec_module(f)


class FreezeTests(unittest.TestCase):
    def test_executing_transitive_helper_must_match_current_checkout(self):
        with tempfile.TemporaryDirectory()as directory:
            root=Path(directory);current=root/'new/experiments/basalt-incremental-support';current.mkdir(parents=True)
            helper=current.parent/'foreign/helper.py';helper.parent.mkdir();helper.write_text('approved')
            manifest=current/'manifest.json';manifest.write_text(json.dumps({'files_sha256':{},'current_import_sources_sha256':{'experiments/foreign/helper.py':f.sha(helper)}}))
            with patch.object(f,'HERE',current):
                f.verify(manifest);helper.write_text('changed')
                with self.assertRaises(ValueError):f.verify(manifest)

    def test_current_copy_drift_rejected_even_when_original_source_matches(self):
        with tempfile.TemporaryDirectory()as directory:
            root=Path(directory);old=root/'old/experiments/basalt-incremental-support';old.mkdir(parents=True)
            current=root/'new/experiments/basalt-incremental-support';current.mkdir(parents=True)
            old_file=old/'module.py';current_file=current/'module.py'
            old_file.write_text('fixed source');current_file.write_text('fixed source')
            manifest=current/'manifest.json'
            manifest.write_text(json.dumps({'files_sha256':{str(old_file):hashlib.sha256(old_file.read_bytes()).hexdigest()}}))
            with patch.object(f,'HERE',current):
                f.verify(manifest)
                current_file.write_text('modified current source')
                with self.assertRaises(ValueError):f.verify(manifest)
                self.assertEqual(old_file.read_text(),'fixed source')

    def test_external_inputs_stay_exact_and_mapping_escapes_fail(self):
        with tempfile.TemporaryDirectory()as directory:
            root=Path(directory);current=root/'current';current.mkdir()
            external=root/'source-external/file';external.parent.mkdir();external.write_text('external')
            with patch.object(f,'HERE',current):
                self.assertEqual(f.actual(str(external)),external)
                for raw in ['/a/experiments/basalt-incremental-support/../escape',
                            '/a/experiments/basalt-incremental-support/x/experiments/basalt-incremental-support/y']:
                    with self.assertRaises(ValueError):f.actual(raw)
                (current/'link').symlink_to(external.parent,target_is_directory=True)
                with self.assertRaises(ValueError):f.actual('/old/experiments/basalt-incremental-support/link/file')

if __name__=='__main__':unittest.main()
