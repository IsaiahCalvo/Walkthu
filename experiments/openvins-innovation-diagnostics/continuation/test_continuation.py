"""Authored stdlib protocol controls; no compiler, benchmark or NumPy import."""
import ast
import json
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch

import build_plan
import common
import gt_free_capture


class ContinuationControls(unittest.TestCase):
    def plan(self, directory):
        cache = directory / 'cache'; cache.mkdir()
        overlay = directory / 'overlay'
        output = directory / 'new'
        objects = ['object-' + str(i) + '.o' for i in range(34)] + [build_plan.UPDATER]
        records = [{'output': name, 'command': '/usr/bin/g++ -O1 -DNDEBUG -std=c++17 -fPIC -o ' + name + ' -c /original/source.cpp'}
                   for name in (build_plan.UPDATER, build_plan.DRIVER)]
        (cache / 'compile_commands.json').write_text(json.dumps(records))
        (cache / 'build.ninja').write_text(
            'build libov_msckf_lib.so: CXX_SHARED_LIBRARY_LINKER__ov_msckf_lib_Release ' + ' '.join(objects) + ' | /original/lib.so\n'
            '  LANGUAGE_COMPILE_FLAGS = -O1 -DNDEBUG\n'
            '  LINK_LIBRARIES = /original/lib.so -lpthread\n'
            '  SONAME = libov_msckf_lib.so\n'
            '  SONAME_FLAG = -Wl,-soname,\n'
            'build walkthu_calibration_driver: CXX_EXECUTABLE_LINKER__walkthu_calibration_driver_Release ' + build_plan.DRIVER + ' | libov_msckf_lib.so\n'
            '  FLAGS = -O1 -DNDEBUG\n'
            '  LINK_LIBRARIES = -Wl,-rpath,' + str(cache) + ' libov_msckf_lib.so /original/lib.so\n')
        return cache, overlay, output

    def test_exact_five_actions_reuse34_old_objects(self):
        with tempfile.TemporaryDirectory() as directory:
            cache, overlay, output = self.plan(Path(directory))
            plan = build_plan.five_actions(cache, overlay, output)
            self.assertEqual([row['name'] for row in plan['actions']],
                             ['compile-updater', 'compile-observer', 'compile-driver', 'link-library', 'link-driver'])
            self.assertEqual(len(plan['reused_library_objects']), 34)
            self.assertTrue(all(Path(row['output']).parent == output for row in plan['actions']))
            self.assertTrue(all(str(cache / build_plan.UPDATER) not in row['argv'] for row in plan['actions']))
            self.assertIn(str(output / build_plan.LIBRARY), plan['actions'][-1]['argv'])
            self.assertIn('-Wl,-rpath,' + str(output), plan['actions'][-1]['argv'])

    def test_changed_cache_action_count_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            cache, overlay, output = self.plan(Path(directory))
            path = cache / 'build.ninja'; path.write_text(path.read_text().replace('object-0.o ', ''))
            with self.assertRaises(ValueError): build_plan.five_actions(cache, overlay, output)

    def test_duplicate_compile_database_output_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            cache, overlay, output = self.plan(Path(directory))
            path = cache / 'compile_commands.json'; rows = json.loads(path.read_text())
            path.write_text(json.dumps(rows + rows[:1]))
            with self.assertRaises(ValueError): build_plan.five_actions(cache, overlay, output)

    def test_compiler_or_existing_depfile_flag_rejected(self):
        for command in ('/unapproved/g++ -o x -c y', '/usr/bin/g++ -MD -o x -c y'):
            with self.subTest(command=command), self.assertRaises(ValueError):
                build_plan.compilation({'command': command}, Path('/new/s'), Path('/new/o'), Path('/new/overlay'))

    def test_actual_make_dependencies_and_empty_phony_rules(self):
        text = '/new/o: /a.h ' + chr(92) + '\n /b.h\n/a.h:\n/b.h:\n'
        result = build_plan.make_dependencies(text, '/new/o')
        self.assertEqual(result, ['/a.h', '/b.h'])

    def test_bad_dependency_targets_duplicates_or_nonempty_extra_rule_rejected(self):
        for text in ('/wrong: /a\n', '/new/o: /a /a\n', '/new/o: /a\n/extra: /b\n', '/new/o: /a\n/new/o: /b\n'):
            with self.subTest(text=text), self.assertRaises(ValueError): build_plan.make_dependencies(text, '/new/o')

    def test_boolean_future_target_or_bracket_mapping_rejected(self):
        for change in ({'query': True}, {'camera_source_ns': '101'}, {'required_raw_bracket_ns': '100'}):
            packet = {'type': 'update', 'query': 0, 'camera_source_ns': '100', 'required_raw_bracket_ns': '101'}
            packet.update(change)
            with self.subTest(change=change), self.assertRaises(ValueError):
                list(gt_free_capture.contextual_packets([packet], ['100'] * 601, [101] * 601))

    def test_exact_original_bracket_context_allowed(self):
        packet = {'type': 'camera_begin', 'query': 0, 'camera_source_ns': '100', 'required_raw_bracket_ns': '101'}
        self.assertEqual(list(gt_free_capture.contextual_packets([packet], ['100'] * 601, [101] * 601)), [packet])

    def test_unreleased_binding_rejects_before_actual_review_access(self):
        with patch.object(common, 'source_guard', return_value=({'source_files': {}}, 'f' * 64)), \
                patch.object(common, 'read_json', return_value={'execute': False}), \
                patch.object(common, 'pinned') as opened:
            with self.assertRaises(ValueError): common.release('/unused', 'a' * 64, 'hook-build', time.monotonic() + 1)
            opened.assert_not_called()

    def test_orphan_attempt_is_not_a_free_retry(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(common, 'EXTERNAL', Path(directory)):
            parent = Path(directory) / 'hook-build-attempts'; parent.mkdir(); (parent / 'orphan').mkdir()
            with self.assertRaises(ValueError): common.fresh_attempt('hook-build', time.monotonic())

    def test_lower_bound_without_matching_final_observation_rejected(self):
        receipt = {'status': 'built', 'no_children_remaining': True, 'within_budget': True, 'cap_s': 300, 'wall_s': 299.}
        terminal = dict(receipt, whole_stage_wall_s=301., after_all_terminal_durable_writes=True)
        with self.assertRaises(ValueError): common.terminal_admission(receipt, terminal, 'built', 300)

    def test_capture_has_no_reference_or_seed_selection_call(self):
        tree = ast.parse(Path(gt_free_capture.__file__).read_text())
        forbidden = {'reference_inputs', 'reference_camera_model', 'score_case', 'load_truth', 'stage', 'prepare_native'}
        calls = {node.func.id if isinstance(node.func, ast.Name) else node.func.attr
                 for node in ast.walk(tree) if isinstance(node, ast.Call) and isinstance(node.func, (ast.Name, ast.Attribute))}
        self.assertFalse(calls & forbidden)
        self.assertEqual(common.CASES, ((.25, False), (.25, True), (.5, False), (.5, True), (1., False), (1., True)))
        self.assertEqual((gt_free_capture.CAP, gt_free_capture.STAGING, gt_free_capture.NATIVE, gt_free_capture.PROCESSING), (1080, 180, 600, 120))


if __name__ == '__main__':
    unittest.main()
