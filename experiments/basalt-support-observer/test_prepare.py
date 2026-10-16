"""Source-only exact-patch/property checks; no compiler or raw data access."""
import hashlib,importlib.util,tempfile,unittest
from pathlib import Path
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('walkthu_support_prepare',HERE/'prepare.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class SourceTests(unittest.TestCase):
    def test_exact_reconstruction_pinned_source(self):
        raw=p.ORIGINAL.read_bytes()
        self.assertEqual(hashlib.sha256(raw).hexdigest(),p.EXPECTED)
        text=raw.decode();helper=(HERE/'graph_observer.inc').read_text()
        modified=p.instrument(text,helper)
        self.assertNotEqual(modified,text)
        for before,after in reversed(p.additions(helper)):
            self.assertEqual(modified.count(after),1)
            modified=modified.replace(after,before,1)
        self.assertEqual(modified,text)

    def test_ambiguous_insertion_fails(self):
        with self.assertRaises(ValueError):p.instrument(p.ORIGINAL.read_text()+'\nnamespace basalt {','')

    def test_external_path_rejects_git_and_symlink_alias(self):
        with self.assertRaises(ValueError):p.external_root(HERE)
        with tempfile.TemporaryDirectory()as directory:
            root=Path(directory);repo=root/'repo';repo.mkdir();(repo/'.git').write_text('gitdir: elsewhere')
            alias=root/'alias';alias.symlink_to(repo,target_is_directory=True)
            with self.assertRaises(ValueError):p.external_root(alias/'output')

if __name__=='__main__':unittest.main()
