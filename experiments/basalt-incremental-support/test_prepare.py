"""Authored source-only reconstruction/ownership controls; no compiler or data."""
import hashlib,importlib.util,tempfile,unittest
from pathlib import Path
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('incremental_support_prepare',HERE/'prepare.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)


class PreparationTests(unittest.TestCase):
    def test_actual_pinned_incremental_cpp_reconstructs_exact(self):
        original=(p.KERNEL/'sqrt_keypoint_vio.cpp').read_text()
        self.assertEqual(hashlib.sha256(original.encode()).hexdigest(),p.CPP_SHA)
        observed=p.observe_incremental(original,(p.OBSERVER/'graph_observer.inc').read_text())
        self.assertIn('walkthu_basalt_support_graph_v1',observed)
        self.assertEqual(original.count('walkthu_basalt_emit(data->t_ns)'),1)
        self.assertIn('out_state_queue->push(data);',observed)
        self.assertEqual(hashlib.sha256((p.KERNEL/'include/basalt/vi_estimator/sqrt_keypoint_vio.h').read_bytes()).hexdigest(),p.HEADER_SHA)

    def test_original_reactor_math_and_existing_gates_restore_exact(self):
        original=(p.REACTOR/'reactor.cpp').read_text()
        self.assertEqual(hashlib.sha256(original.encode()).hexdigest(),p.REACTOR_SHA)
        patched=p.patch_reactor(original)
        for untouched in ['const bool eligible = authored && support.sourceValid',
                          'if (!finite || !clock || current->maximumConsumedGap > 20000000)',
                          'extra["metric_pose"] = nullptr;','extra["walking_heading"] = nullptr;']:
            self.assertIn(untouched,patched)
        self.assertIn('collector().start(session->estimator.get())',patched)
        self.assertIn('collector().retire(current->estimator.get())',patched)

    def test_ambiguous_boundary_and_repository_output_rejected(self):
        with self.assertRaises(ValueError):p.patch_reactor((p.REACTOR/'reactor.cpp').read_text()+'\n#include "common.h"\n')
        with self.assertRaises(ValueError):p.external(HERE/'bad-generated-output')
        with tempfile.TemporaryDirectory()as directory:
            alias=Path(directory)/'alias';alias.symlink_to(HERE,target_is_directory=True)
            with self.assertRaises(ValueError):p.external(alias/'bad-output')

if __name__=='__main__':unittest.main()
