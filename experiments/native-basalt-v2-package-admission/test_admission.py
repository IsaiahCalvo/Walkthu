"""MIT. Authored refusal controls only. No fake receipt is runtime evidence."""
import copy
from pathlib import Path
import tempfile
import unittest
import json
import hashlib
import admission
import level1
import level2


def draft():
    h = 'a'*64
    expected = dict.fromkeys(level1.FIELDS, h)
    expected['model'] = dict.fromkeys(('calibration_sha256', 'config_sha256', 'declaration_sha256'), h)
    expected['android_api'] = 35
    sources = dict.fromkeys(level2.PRODUCTION, h)
    n = {**dict.fromkeys(level2.NATIVE_FACTS, True), 'process_id': 123, 'process_start_ticks': '456',
         'calls': 18, 'emissions': 8, 'witnesses': 8, 'owner_withdrawals': 1,
         'drained_close': True, 'last_sequence': '8',
         **dict.fromkeys(('context_sha256', 'registration_sha256', 'owner_token_sha256', 'private_journal_sha256'), h)}
    proof = {'schema': level2.SCHEMA, 'status': 'passed-android-production-v2-service-only',
        'android_executed': True, 'service_binder_exercised': True, 'runtime_contract': 'walkthu-native-jni-batch/v2',
        'abi': 'x86_64', 'level1_proof_sha256': h, **expected, 'production_sources': sources, 'native': n,
        'RN_module_exercised': False, 'native_qualified': False, 'hardware_qualified': False}
    tool = {'schema': 'walkthu-native-v2-Service-Android-tool/v1', 'scope': 'actual-service-instrumentation-command',
        'actual_guest_outer_exit': 0, 'actual_guest_inner_exit': 0, 'actual_tool_exit': 0,
        'final_owned': [], 'remaining_groups': [], 'actual_whole_s': 1}
    owner = {'status': 'passed', 'scope': 'actual-whole-guest-owner', 'actual_exit': 0,
        'actual_outer_tool_exit': 0, 'remaining_owned': [], 'remaining_groups': [], 'source_pre_post_held': True,
        'actual_whole_s': 1, 'declared_whole_s': 3990,
        'service_v2_status': 'passed-public8-android-production-v2-service-only',
        'service_v2_private_journal_sha256': h, 'service_v2_native_closed': True,
        'service_v2_binder_death_observed': True, 'service_v2_old_process_absent': True,
        'service_v2_process_id': 123, 'service_v2_process_start_ticks': '456', 'level1_proof_sha256': h,
        'service_v2_calls': 18, 'service_v2_emissions': 8, 'service_v2_witnesses': 8}
    return proof, tool, owner, expected, h, sources


class PackageAdmissionRefusals(unittest.TestCase):
    def test_missing_real_proofs_cannot_emit_or_stage(self):
        with tempfile.TemporaryDirectory() as tmp:
            destination = Path(tmp)/'must-not-exist'
            with self.assertRaisesRegex(ValueError, 'unavailable'):
                admission.publish({'schema': 'walkthu-native-v2-package-admission-plan/v1', 'abi': 'x86_64',
                                   'level1': None, 'level2': None}, destination)
            self.assertFalse(destination.exists())

    def test_x86_proof_does_not_admit_arm64_or_ios(self):
        for abi in ('arm64-v8a', 'ios', 'x86'):
            with self.assertRaisesRegex(ValueError, 'x86-only'):
                admission.prepare({'schema': 'walkthu-native-v2-package-admission-plan/v1', 'abi': abi})

    def test_compileSDK_does_not_replace_actual_tested_API(self):
        args = list(draft()); args[0]['android_api'] = 36
        with self.assertRaisesRegex(ValueError, 'Android-API'):
            level2.validate(*args)

    def test_direct_jni_cannot_be_substituted_for_Service(self):
        args = list(draft()); args[0]['schema'] = level1.SCHEMA
        with self.assertRaisesRegex(ValueError, 'Level2'):
            level2.validate(*args)

    def test_foreign_Level1_proof_and_unchanged_ELF_are_not_enough(self):
        args = list(draft()); args[0]['level1_proof_sha256'] = 'b'*64
        with self.assertRaisesRegex(ValueError, 'same-Level1'):
            level2.validate(*args)

    def test_each_native_counter_boolean_or_incomplete_is_refused(self):
        for key in ('calls', 'emissions', 'witnesses', 'owner_withdrawals'):
            args = list(draft()); args[0]['native'][key] = True
            with self.subTest(key=key), self.assertRaisesRegex(ValueError, 'counter'):
                level2.validate(*args)

    def test_missing_critical_observation_is_not_assumed_true(self):
        for key in level2.NATIVE_FACTS:
            args = list(draft()); del args[0]['native'][key]
            with self.subTest(key=key), self.assertRaisesRegex(ValueError, 'native-fact'):
                level2.validate(*args)

    def test_unbind_without_binder_death_and_PID_exit_is_not_close(self):
        args = list(draft()); args[0]['native']['old_process_absent'] = None
        with self.assertRaisesRegex(ValueError, 'native-fact'):
            level2.validate(*args)

    def test_same_PID_with_foreign_start_ticks_is_not_same_process(self):
        args = list(draft()); args[2]['service_v2_process_start_ticks'] = '457'
        with self.assertRaisesRegex(ValueError, 'process-retirement'):
            level2.validate(*args)

    def test_changed_production_source_is_not_the_tested_service(self):
        args = list(draft()); args[0]['production_sources'] = {**args[5], 'NativeCallsV2.kt': 'b'*64}
        with self.assertRaisesRegex(ValueError, 'production-Service'):
            level2.validate(*args)

    def test_old_thirteen_sources_cannot_qualify_the_new_model_directory_helper(self):
        args = list(draft())
        old_sources = {key: value for key, value in args[5].items() if key != 'ModelDirectory.kt'}
        self.assertEqual(len(old_sources), 13)
        args[0]['production_sources'] = old_sources
        # Even a mutually consistent old proof and old expected set is insufficient.
        args[5] = old_sources
        with self.assertRaisesRegex(ValueError, 'production-Service'):
            level2.validate(*args)

    def test_tool_failure_timeout_or_live_residue_blocks(self):
        for mutate in (lambda t: t.update(actual_tool_exit=1), lambda t: t.update(actual_whole_s=901),
                       lambda t: t.update(final_owned=[123])):
            args = list(draft()); mutate(args[1])
            with self.assertRaises(ValueError):
                level2.validate(*args)

    def test_no_RN_or_hardware_promotion_can_be_smuggled_in(self):
        for key in ('RN_module_exercised', 'native_qualified', 'hardware_qualified'):
            args = list(draft()); args[0][key] = True
            with self.assertRaisesRegex(ValueError, 'physical-promotion'):
                level2.validate(*args)

    def test_static_build_alone_is_never_Android_evidence(self):
        with self.assertRaisesRegex(ValueError, 'NDK-build-publication'):
            admission.static_proof({'status': 'passed-GNU-core'}, {}, {}, {}, {}, {})

    def test_provisional_triplet_cannot_invent_its_publishers_actual_exit(self):
        # Real temporary file/hash plumbing, entirely authored refusal metadata.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            def write(name, value):
                p = root/name; body = json.dumps(value).encode(); p.write_bytes(body)
                return {'path': str(p), 'realpath': str(p.resolve()), 'bytes': len(body),
                        'sha256': hashlib.sha256(body).hexdigest()}
            binding = {'schema': 'walkthu-V2-package-Level2-binding/v1',
                       **{k: write(k+'.json', {'authored': True}) for k in ('proof', 'tool', 'owner')}}
            files = {k+'.json': binding[k] for k in ('proof', 'tool', 'owner')}
            files['binding.json'] = write('binding.json', binding)
            index = write('publication.json', {'schema': 'walkthu-native-v2-android-proof-publication/v1',
                'level': 'production-Service-Level2', 'files': files, 'raw_contents_in_publication': False})
            for exit_code, status in [(1, 'passed-observed-publisher-terminal'), (0, 'failed-or-unknown')]:
                observation = write('observation.json', {'schema': 'walkthu-native-v2-android-proof-publisher-tool/v1',
                    'status': status, 'actual_tool_exit': exit_code, 'publication_path': index['path'],
                    'publication_sha256': index['sha256'], 'source_pre_post_held': True,
                    'final_owned': [], 'remaining_groups': []})
                with self.subTest(exit=exit_code, status=status), self.assertRaisesRegex(ValueError, 'actual-publisher-exit'):
                    admission.publication(index, observation, binding, 'production-Service-Level2', {})


if __name__ == '__main__':
    unittest.main(verbosity=2)
