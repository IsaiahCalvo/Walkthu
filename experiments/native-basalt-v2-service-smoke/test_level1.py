"""MIT. Authored helper negatives only; never a Level1 proof producer."""
import unittest
import copy
from level1 import validate, admit


class RefusalControls(unittest.TestCase):
    def test_no_missing_or_draft_Level1(self):
        for proof in ({}, {'schema':'walkthu-native-batch-v2-android-jni-proof/v1', 'status':'draft'}):
            with self.assertRaises(ValueError): validate(proof, {}, {}, {})

    def test_ABI1_or_Linux_is_not_Android_Level1(self):
        for schema in ('walkthu-native-jni-batch/v1', 'walkthu-GNU-v2-runtime-tool-observation/v1'):
            with self.assertRaises(ValueError): validate({'schema':schema, 'status':'passed'}, {}, {}, {})

    def test_flags_without_actual_three_evidence_files_are_not_binding(self):
        with self.assertRaises(ValueError): admit({'schema':'walkthu-V2-Service-Level1-binding/v1', 'passed':True}, {})

    def test_service_is_not_direct_Level1(self):
        with self.assertRaises(ValueError):
            validate({'schema':'walkthu-native-batch-v2-android-jni-proof/v1', 'status':'passed-android-direct-jni-only',
                      'android_executed':True, 'service_binder_exercised':True}, {}, {}, {})

    def test_explicit_direct_and_whole_scopes_cannot_substitute(self):
        # Authored scalars only: validate() emits no proof/file/hash authority.
        expected = {k:'a'*64 for k in ('artifact_sha256', 'facade_sha256', 'source_receipt_sha256',
            'source_manifest_sha256', 'runtime_sha256', 'case_sha256')}
        expected['model'] = {k:'b'*64 for k in ('calibration_sha256', 'config_sha256', 'declaration_sha256')}
        native = dict(process_id=123, jni_calls=19, witnesses=8, emissions=8, drained_close=True, last_sequence='8')
        for key in ('all_pre_submit_inputs_verified', 'all_witness_bodies_verified', 'all_consumed_watermarks_verified',
                    'all_model_source_scopes_verified', 'registration_verified', 'installed_native_files_verified'):
            native[key] = True
        for key in ('context_sha256', 'registration_sha256', 'owner_token_sha256', 'private_journal_sha256'):
            native[key] = 'c'*64
        proof = dict(expected, schema='walkthu-native-batch-v2-android-jni-proof/v1',
            status='passed-android-direct-jni-only', android_executed=True, service_binder_exercised=False,
            runtime_contract='walkthu-native-jni-batch/v2', abi='x86_64', native=native,
            native_qualified=False, hardware_qualified=False)
        tool = dict(schema='walkthu-native-v2-direct-Android-tool/v1', scope='actual-direct-instrumentation-command',
            actual_tool_exit=0, actual_guest_outer_exit=0, actual_guest_inner_exit=0,
            actual_whole_s=12.5, final_owned=[], remaining_groups=[])
        owner = dict(status='passed', scope='actual-whole-guest-owner', actual_exit=0,
            actual_outer_tool_exit=0, actual_whole_s=1200, declared_whole_s=3990,
            remaining_owned=[], remaining_groups=[], source_pre_post_held=True)
        validate(proof, tool, owner, expected) # component12.5 and whole1200 have distinct limits
        for target, key, value in [('tool','scope','actual-whole-guest-owner'),
                ('tool','actual_whole_s',901), ('tool','actual_guest_outer_exit',1),
                ('tool','actual_guest_inner_exit',1), ('owner','scope','actual-direct-instrumentation-command'),
                ('owner','actual_outer_tool_exit',1), ('owner','actual_exit',1),
                ('owner','actual_whole_s',3991), ('owner','declared_whole_s',3991)]:
            t, o = copy.deepcopy(tool), copy.deepcopy(owner)
            (t if target == 'tool' else o)[key] = value
            with self.subTest(target=target, key=key, value=value), self.assertRaises(ValueError):
                validate(proof, t, o, expected)


if __name__ == '__main__': unittest.main()
