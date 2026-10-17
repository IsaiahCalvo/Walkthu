"""MIT. Authored helper negatives only; never a Level1 proof producer."""
import unittest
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


if __name__ == '__main__': unittest.main()
