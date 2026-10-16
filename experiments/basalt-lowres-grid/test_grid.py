"""Authored configuration and no-execution-budget checks; no data access."""
import importlib.util,json,sys,tempfile,unittest
from pathlib import Path
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('walkthu_grid_prepare_test',HERE/'prepare.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
spec=importlib.util.spec_from_file_location('walkthu_grid_run_test',HERE/'replay.py')
r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r)

class GridTests(unittest.TestCase):
    def test_scalar_area_formula_changes_only_grid(self):
        original={'value0':{p.KEY:40,'pattern':51,'levels':3},'other':False}
        before=json.loads(json.dumps(original));result=p.variant(original)
        self.assertEqual(original,before)
        self.assertEqual(result['value0'][p.KEY],11)
        result['value0'][p.KEY]=40
        self.assertEqual(result,original)
    def test_unexpected_original_rejected(self):
        with self.assertRaises(ValueError):p.variant({'value0':{p.KEY:50}})
    def test_cell_density_not_total_track_bound(self):
        self.assertEqual((512//40)*(512//40),144)
        self.assertEqual((160//40)*(120//40),12)
        self.assertEqual((160//11)*(120//11),140)
    def test_raw_output_path_rejects_repository_and_descendants(self):
        for path in [HERE,HERE.parents[1],HERE/'../basalt-lowres-grid']:
            with self.assertRaises(ValueError):r.external_root(path)
        self.assertEqual(r.external_root('/workspace/scratch/basalt-lowres-grid-external'),Path('/workspace/scratch/basalt-lowres-grid-external'))

    def test_raw_output_rejects_other_git_worktree_and_symlink(self):
        with tempfile.TemporaryDirectory() as directory:
            base=Path(directory);repo=base/'another-checkout';repo.mkdir()
            (repo/'.git').write_text('gitdir: external-worktree-metadata')
            alias=base/'alias';alias.symlink_to(repo,target_is_directory=True)
            for path in [repo/'new-raw-folder',alias/'new-raw-folder']:
                with self.assertRaises(ValueError):r.external_root(path)

    def test_exhausted_budget_never_spawns_child(self):
        self.assertEqual(r.execute(['never-execute'],HERE/'not-created.log',0),(None,0))
        self.assertFalse((HERE/'not-created.log').exists())

if __name__=='__main__':unittest.main()
