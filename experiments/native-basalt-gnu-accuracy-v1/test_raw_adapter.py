"""MIT. Authored RawVerified mutations only; no real trace, GT or estimator."""
import ast
import copy
import hashlib
import json
from pathlib import Path
import unittest
from raw_adapter import RawAdapter, adapt_rows

HERE = Path(__file__).resolve().parent


def sealed(maximum=7):
    config = json.dumps({'value0': {'config.vio_max_iterations': maximum}}, sort_keys=True).encode()
    declaration = {'schema': 'walkthu-native-jni-model-declaration/v1', 'source_clock': 'authored-source',
        'clock_epoch': 'authored-clock', 'frame_epoch': 'authored-frame', 'image_processing_identity': 'authored-processing',
        'processing_implementation_sha256': 'd'*64, 'profile_restart_key': 'authored-profile',
        'calibration_sha256': 'b'*64, 'config_sha256': hashlib.sha256(config).hexdigest(),
        'source_vector_frame': 'authored-IMU-frame', 'accel_unit': 'm/s2', 'gyro_unit': 'rad/s'}
    context = {k: v for k, v in declaration.items() if k not in ('schema', 'accel_unit', 'gyro_unit')}
    context.update(schema='walkthu-owned-native-model-context/v1', trust_boundary='owned-native-process-verified-model-copies',
        artifact_sha256='a'*64, owner_token='1'*32, process_id=123,
        elf_identity_scope='dladdr-regular-file-image-hash-not-package-signature-or-mapped-pages-attestation',
        processing_hash_scope='caller-declared-external-processing-source-not-runtime-code-attestation',
        native_qualified=False, physical_accuracy=None, sensor_to_host_mapping=None,
        camera_imu_mapping_qualification=None, private_service_process_attestation=None, processing_qualification=None)
    registration = {'contract': 'basalt-trial-continuity-registration-v1', 'complete': True, 'handle': 1,
        'frame_sequence_at_registration': 0, 'initialization_count': 1, 'world_establishment_count': 0,
        'physical_same_world': None, 'engine_generation': '1', 'source_owned_engine_generation': '2',
        'world_generation': '2', 'observer_local_instance_epoch': '3', 'diagnostic_owner_epoch': '4',
        'restart_key': 'authored-frame:1',
        'context': {k: context[k] for k in ('calibration_sha256', 'config_sha256', 'image_processing_identity')},
        **{k: context[k] for k in ('source_clock', 'clock_epoch', 'frame_epoch')}}
    return dict(native_context=context, registration=registration,
                declaration_utf8=json.dumps(declaration, sort_keys=True).encode(), config_utf8=config)


def authored(n=1, maximum=7):
    setup = sealed(maximum)
    c, r = setup['native_context'], setup['registration']
    rows = []
    for i in range(n):
        target = str(9007199254740993+i*50_000_000)
        consumed = str(int(target)+1_000_000)
        scope = {k: c[k] for k in ('source_clock', 'clock_epoch', 'frame_epoch')}
        observer = {'abi_version': 1, 'qualification': 'diagnostic-only', 'native_qualified_position': False,
            'available': True, 'metadata_complete': True, 'invalid_event': False,
            **dict.fromkeys(('source_emission_revision', 'duplicate_events', 'dropped_events', 'linearization_order_failures',
                             'callback_faults_before_emit', 'invalid_raw_clock_events', 'dropped_frames'), 0),
            'local_instance_epoch': '3', 'reactor_handle': 1, 'target_ns': target, 'consumed_raw_imu_ns': consumed, **scope,
            'optimizer_begin': {'attempted': True, 'active_states': 3},
            'optimizer_finish': {'converged': False, 'terminated': False, 'iterations': maximum+1,
                'rejected_iterations': 0, 'source_reason': '', 'reason_bytes': 0, 'reason_truncated': False},
            'linearizations': [{'iteration': j, 'numerically_valid': True, 'linearization_error': float(maximum+2-j)}
                               for j in range(maximum+1)]}
        q = {'contract': 'basalt-trial-continuity-v1', 'complete': True,
            'phase': 'sealed-post-optimize-and-marginalize-emission', 'source_emission_revision': 0,
            'registration': copy.deepcopy(r), 'target_ns': target, 'frame_sequence': str(i+1),
            'consumed_raw_imu_ns': consumed, 'initialization_count': 1, 'world_establishment_count': 1,
            **{k: r[k] for k in ('handle', 'observer_local_instance_epoch', 'diagnostic_owner_epoch',
                                 'engine_generation', 'source_owned_engine_generation')}, **scope}
        d = {'native_context': copy.deepcopy(c), 'target_ns': target, 'capture_id': 'authored-capture-'+str(i),
            'consumed_imu_ns': consumed, 'emission_steady_ns': str(1000+i*50_000_000),
            'receipt_steady_ns': str(1001+i*50_000_000), 'revision': 0, 'native_qualified_position': False,
            'synthetic_support_eligible': False, 'sensor_to_host_mapping': None, 'physical_up_qualification': None,
            'source_valid': True, 'finite': True, 'frame': 'Basalt-local-world-from-IMU-body-T_world_imu',
            'units': 'm', 'maximum_consumed_imu_gap_ns': '5000000', 'position': [i*.01, 2, 3], 'quaternion_wxyz': [1, 0, 0, 0],
            'solver_continuity': q, 'source_support_observer': observer, **scope}
        decision = {'index': i, 'witnessSha256': 'e'*64, 'policy': 'evaluated', 'strictState': 'conditional',
            'strictReason': 'authored-strict', 'modelState': 'compatible', 'modelReason': 'authored-model',
            'eligible': True, 'candidate': {'xM': 999, 'yM': 999, 'upM': 999}, 'retireRequired': False,
            'nativeQualified': False, 'physicalAccuracy': None}
        rows.append(dict(index=i, diagnosticOutput=d, nativeContext=copy.deepcopy(c),
                         registration=copy.deepcopy(r), policyDecision=decision))
    return setup, rows


def convert(setup, rows):
    return adapt_rows(rows, **setup, queries=len(rows))


def lose_then_retire(rows, index=1):
    rows[index]['policyDecision'].update(retireRequired=True, modelState='incompatible', modelReason='authored-model-loss')
    for row in rows[index+1:]:
        row['policyDecision'].update(policy='retired', strictState='not-invoked-policy-retired',
            strictReason='sticky-prior-policy-retirement', modelState='not-invoked-policy-retired',
            modelReason='no-policy-revival', eligible=False, candidate=None, retireRequired=True)


class RawAdapterControls(unittest.TestCase):
    def test_all601_and_exact_schema(self):
        s, rows = authored(601)
        result = convert(s, rows)
        tree = ast.parse((HERE/'normalized.py').read_text())
        expected = next(ast.literal_eval(n.value) for n in tree.body
                        if isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id == 'ROW_KEYS' for t in n.targets))
        self.assertEqual(len(result), 601); self.assertEqual(set(result[-1]), expected)
        self.assertEqual(result[-1]['index'], 600); self.assertEqual(result[-1]['source_camera_index'], 600)
        self.assertEqual(result[0]['source_ns'], '9007199254740993')

    def test_actual_raw_pose_never_candidate_coordinates(self):
        s, r = authored(); self.assertEqual(convert(s, r)[0]['position'], [0, 2, 3])

    def test_retirement_does_not_discard_diagnostic_poses(self):
        s, r = authored(4); lose_then_retire(r)
        out = convert(s, r)
        self.assertEqual([v['policy_state'] for v in out], ['conditional', 'lost', 'retired', 'retired'])
        self.assertTrue(all(v['source_pose_validated'] for v in out)); self.assertEqual(out[-1]['position'], [.03, 2, 3])

    def test_model_retirement_dominates_conditional_strict(self):
        s, r = authored(); r[0]['policyDecision'].update(retireRequired=True, modelReason='actual-model-reason')
        out = convert(s, r)[0]; self.assertEqual(out['policy_state'], 'lost'); self.assertEqual(out['policy_reason'], 'actual-model-reason')

    def test_no_policy_reactivation(self):
        s, r = authored(3); r[0]['policyDecision']['retireRequired'] = True
        with self.assertRaisesRegex(ValueError, 'reactivation'): convert(s, r)

    def test_no_retired_first_row(self):
        s, r = authored(); r[0]['policyDecision']['policy'] = 'retired'
        with self.assertRaises(ValueError): convert(s, r)

    def test_missing_and_extra_source_rows(self):
        s, r = authored(2)
        with self.assertRaisesRegex(ValueError, 'missing'): adapt_rows(r[:1], **s, queries=2)
        with self.assertRaises(ValueError): adapt_rows(r, **s, queries=1)

    def test_boolean_and_skipped_indices(self):
        for value in (False, 1):
            s, r = authored(); r[0]['index'] = value
            with self.assertRaises(ValueError): convert(s, r)

    def test_each_seven_scope_source_substitution_is_refused(self):
        for key in ('source_clock', 'clock_epoch', 'frame_epoch', 'artifact_sha256',
                    'calibration_sha256', 'config_sha256', 'processing_implementation_sha256'):
            s, r = authored(); r[0]['nativeContext'][key] = 'foreign'
            with self.assertRaises(ValueError): convert(s, r)

    def test_foreign_diagnostic_context_or_registration(self):
        for field in ('native_context', 'solver_continuity'):
            s, r = authored()
            if field == 'native_context': r[0]['diagnosticOutput'][field]['owner_token'] = '2'*32
            else: r[0]['diagnosticOutput'][field]['registration']['handle'] = 2
            with self.assertRaises(ValueError): convert(s, r)

    def test_expected_context_is_owned_before_caller_mutation(self):
        s, r = authored(); adapter = RawAdapter(**s, queries=1); s['native_context']['owner_token'] = '2'*32
        self.assertTrue(adapter.adapt(r[0])['source_pose_validated'])

    def test_actual_config_budget_seven_and_fifteen(self):
        for maximum in (7, 15):
            s, r = authored(maximum=maximum); adapter = RawAdapter(**s, queries=1)
            self.assertEqual(adapter.adapt(r[0])['solver_class'], 'budget-exhausted-with-accepted-step')
            self.assertEqual(adapter.finish()['configuredMaximumIndex'], maximum)

    def test_config_hash_cannot_be_replaced_by_claimed_budget(self):
        s, r = authored(); s['config_utf8'] = b'{"value0":{"config.vio_max_iterations":15}}'
        with self.assertRaisesRegex(ValueError, 'config-bytes'): convert(s, r)

    def test_boolean_budget_and_duplicate_config_are_refused(self):
        s, r = authored(maximum=True)
        with self.assertRaises(ValueError): convert(s, r)
        s, r = authored(); s['config_utf8'] = b'{"value0":{},"value0":{}}'
        with self.assertRaisesRegex(ValueError, 'duplicate'): convert(s, r)

    def test_converged_warmup_and_malformed_classes_preserved(self):
        for mode, category in [('converged', 'converged'), ('warmup', 'warmup'), ('malformed', 'unknown-or-malformed')]:
            s, r = authored(); o = r[0]['diagnosticOutput']['source_support_observer']
            if mode == 'converged': o['optimizer_finish'].update(converged=True, terminated=True)
            elif mode == 'warmup': o.update(optimizer_begin={'attempted': False}, optimizer_finish=None, linearizations=[])
            else: o['optimizer_finish']['iterations'] = True
            self.assertEqual(convert(s, r)[0]['solver_class'], category)

    def test_unknown_world_is_not_initialized_by_finite(self):
        s, r = authored(); r[0]['diagnosticOutput']['solver_continuity']['world_establishment_count'] = None
        out = convert(s, r)[0]; self.assertIsNone(out['initialized']); self.assertFalse(out['source_pose_validated']); self.assertIsNone(out['position'])

    def test_known_uninitialized_state_stays_false(self):
        s, r = authored(); r[0]['diagnosticOutput']['solver_continuity'].update(complete=False, initialization_count=0, world_establishment_count=0)
        out = convert(s, r)[0]; self.assertFalse(out['initialized']); self.assertFalse(out['source_pose_validated'])

    def test_unknown_certificate_is_not_finite_pose_admission(self):
        s, r = authored(); r[0]['diagnosticOutput']['solver_continuity'] = None
        out = convert(s, r)[0]; self.assertIsNone(out['initialized']); self.assertFalse(out['source_pose_validated'])

    def test_complete_wrong_world_or_boolean_counter_is_contradictory(self):
        for key, value in [('world_establishment_count', 0), ('initialization_count', True), ('initialization_count', 2)]:
            s, r = authored(); r[0]['diagnosticOutput']['solver_continuity'][key] = value
            with self.assertRaises(ValueError): convert(s, r)

    def test_unknown_or_false_finite_remains_null(self):
        for finite in (None, False):
            s, r = authored(); r[0]['diagnosticOutput']['finite'] = finite
            out = convert(s, r)[0]; self.assertFalse(out['source_pose_validated']); self.assertIsNone(out['position']); self.assertIsNone(out['quaternion_wxyz'])

    def test_nonfinite_or_nonunit_explicit_finite_pose_refused(self):
        for key, value in [('position', [float('nan'), 0, 0]), ('quaternion_wxyz', [2, 0, 0, 0]), ('position', [True, 0, 0])]:
            s, r = authored(); r[0]['diagnosticOutput'][key] = value
            with self.assertRaises(ValueError): convert(s, r)

    def test_observer_faults_preserve_class_and_withdraw_pose(self):
        s, r = authored(); r[0]['diagnosticOutput']['source_support_observer']['dropped_events'] = 1
        out = convert(s, r)[0]; self.assertEqual(out['solver_class'], 'observer-fault'); self.assertFalse(out['source_pose_validated'])

    def test_foreign_registered_observer_and_engine_refused(self):
        for field in ('observer', 'engine'):
            s, r = authored(); d = r[0]['diagnosticOutput']
            if field == 'observer': d['source_support_observer']['local_instance_epoch'] = '8'
            else: d['solver_continuity']['engine_generation'] = '8'
            with self.assertRaises(ValueError): convert(s, r)

    def test_exact_certificate_target_sequence_and_clock(self):
        for key, value in [('target_ns', '1'), ('frame_sequence', '2'), ('source_clock', 'foreign')]:
            s, r = authored(); r[0]['diagnosticOutput']['solver_continuity'][key] = value
            with self.assertRaises(ValueError): convert(s, r)

    def test_no_native_clock_receipt_or_order_substitution(self):
        for key, value in [('target_ns', '09007199254740993'), ('consumed_imu_ns', '9007199254740993'), ('receipt_steady_ns', '999')]:
            s, r = authored(); r[0]['diagnosticOutput'][key] = value
            with self.assertRaises(ValueError): convert(s, r)

    def test_camera_frame_cannot_be_scored_as_IMU_body_world(self):
        s, r = authored(); r[0]['diagnosticOutput']['frame'] = 'camera-frame'
        with self.assertRaisesRegex(ValueError, 'IMU-body-world-metres'): convert(s, r)

    def test_centimetres_cannot_be_scored_as_metres(self):
        s, r = authored(); r[0]['diagnosticOutput']['units'] = 'cm'
        with self.assertRaisesRegex(ValueError, 'IMU-body-world-metres'): convert(s, r)

    def test_consumed_IMU_gap_above_original_bound_is_refused(self):
        s, r = authored(); r[0]['diagnosticOutput']['maximum_consumed_imu_gap_ns'] = '20000001'
        with self.assertRaisesRegex(ValueError, 'consumed-IMU-gap'): convert(s, r)
        r[0]['diagnosticOutput']['maximum_consumed_imu_gap_ns'] = '20000000'
        self.assertTrue(convert(s, r)[0]['source_pose_validated'])

    def test_consumed_IMU_gap_requires_explicit_canonical_ns(self):
        for value in (True, 5000000, '05000000', '-1', None):
            s, r = authored(); r[0]['diagnosticOutput']['maximum_consumed_imu_gap_ns'] = value
            with self.assertRaises(ValueError): convert(s, r)

    def test_capture_reuse_is_not_a_second_frame(self):
        s, r = authored(2); r[1]['diagnosticOutput']['capture_id'] = r[0]['diagnosticOutput']['capture_id']
        with self.assertRaises(ValueError): convert(s, r)

    def test_source_invalid_does_not_gain_pose_authority(self):
        s, r = authored(); r[0]['diagnosticOutput']['source_valid'] = False
        self.assertFalse(convert(s, r)[0]['source_pose_validated'])

    def test_no_caller_pose_validation_flag_is_consumed(self):
        s, r = authored(); r[0]['source_pose_validated'] = True
        with self.assertRaises(ValueError): convert(s, r)

    def test_finish_never_claims_runtime_or_cursor_retirement(self):
        s, r = authored(); a = RawAdapter(**s, queries=1); a.adapt(r[0]); out = a.finish()
        self.assertIsNone(out['runtimeVerified']); self.assertIsNone(out['nativeRetirementVerified']); self.assertIsNone(out['rawCursorCompletionVerified']); self.assertFalse(out['candidateAuthority'])

    def test_prefix_and_input_ownership_are_unchanged(self):
        s, r = authored(8); old = copy.deepcopy((s, r)); full = convert(s, r)
        self.assertEqual(full[:3], adapt_rows(r[:3], **s, queries=3)); self.assertEqual((s, r), old)


if __name__ == '__main__': unittest.main(verbosity=2)
