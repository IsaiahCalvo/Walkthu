"""Authored metadata-only controls; no native, matrix solver or public data."""
import copy
import hashlib
import json
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch

from receive_capture import CASES, checked_json, phase_records, receive


def record(query, update):
    return {'query': query, 'update': update,
            'original_gates': {'valid_original_innovations': 2, 'invalid_original_innovations': 0,
                               'upstream_accepted': 1, 'upstream_rejected': 1, 'nis_per_dof_mean': 3.},
            'information': {'information_status': 'local-linear-accepted-measurements-only', 'conditional_rank': 1,
                            'calibration_labels': ['intrinsic:camera0:fx'], 'parameter_unit_scales': [512.]}}


def receipt():
    return {'schema': 'walkthu-openvins-innovation-hook-capture-v1', 'status': 'completed-diagnostics',
            'query_denominator': 601, 'warmup_denominator': 401, 'suffix_denominator': 200,
            'reference_K_GT_pose_labels_opened': False, 'seed_selected': None, 'metric_provider_qualified': False,
            'source_to_session_clock_mapping': None, 'all_native_commands_succeeded': False,
            'cases': [{'index': i, 'focal_fraction': f, 'refine': r, 'status': 'failed',
                       'execution': {'status': 'failed', 'exit_code': 2, 'no_children_remaining': True},
                       'diagnostics': {'status': 'unavailable'}} for i, (f, r) in enumerate(CASES)]}


class ReceiverTests(unittest.TestCase):
    def test_all_six_unknown_failed_outcomes_and_denominators_are_retained(self):
        result = receive(receipt(), Path('/unused'), time.monotonic()+1)
        self.assertEqual(len(result['cases']), 6)
        self.assertFalse(result['all_native_commands_succeeded'])
        self.assertTrue(all(row['native_case_status']=='failed' and row['suffix'] is None and
                            row['suffix_denominator']==200 for row in result['cases']))
        self.assertFalse(result['provider_eligible']); self.assertIsNone(result['seed_selected'])

    def test_exact401_boundary_and_saved_rank_are_only_counted(self):
        rows = [record(400, 0), record(401, 1)]
        self.assertEqual(phase_records(rows, 0, 401)['updates'], 1)
        suffix = phase_records(rows, 401, 601)
        self.assertEqual(suffix['camera_denominator'], 200)
        self.assertEqual(suffix['cameras_without_updates'], 199)
        self.assertEqual(suffix['saved_conditional_rank_counts'], {'1/1': 1})
        self.assertEqual(suffix['saved_nis_per_dof_weighted_mean'], 3.)

    def test_complete_diagnostics_never_recover_a_failed_native_case(self):
        data = receipt(); root = Path('/unused')
        data['cases'][0]['diagnostics']={'status':'native-failed-diagnostics-only',
            'summary_path':str(root/'case-0-summary.json'),'summary_sha256':'a'*64}
        summary={'schema':'walkthu-openvins-innovation-summary-v1','status':'native-failed-diagnostics-only',
                 'cameras':601,'updates':1,'cameras_without_msckf_update':600,'records':[record(401,0)],
                 'candidate_completed_successfully':False,'seed_selected':None,'metric_provider_qualified':False,
                 'global_observability_certificate':False,'source_to_session_clock_mapping':None}
        with patch('receive_capture.checked_json',return_value=summary):result=receive(data,root,time.monotonic()+1)
        case=result['cases'][0]
        self.assertEqual(case['receiver_status'],'saved-diagnostics-only')
        self.assertFalse(case['diagnostic_native_completed']);self.assertFalse(case['provider_eligible'])
        self.assertEqual(case['native_exit_code'],2)

    def test_misdirected_pose_reference_or_other_case_path_is_not_opened(self):
        for name in ('groundtruth.csv','case-0-publications.jsonl','case-1-summary.json'):
            data=receipt();data['cases'][0]['diagnostics']={'summary_path':'/unused/'+name,'summary_sha256':'a'*64}
            with patch('receive_capture.checked_json') as reader:
                result=receive(data,Path('/unused'),time.monotonic()+1)
                reader.assert_not_called()
            self.assertEqual(result['cases'][0]['receiver_status'],'unavailable')

    def test_exact_metadata_hash_is_required_without_loading_a_numerical_module(self):
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/'summary.json';body=b'{"value": 1}\n';path.write_bytes(body)
            self.assertEqual(checked_json(path,hashlib.sha256(body).hexdigest(),time.monotonic()+1,100),{'value':1})
            with self.assertRaises(ValueError):checked_json(path,'0'*64,time.monotonic()+1,100)
        data=receipt();data['cases'][1]['refine']=1
        with self.assertRaises(ValueError):receive(data,Path('/unused'),time.monotonic()+1)


if __name__=='__main__':unittest.main()
