"""Scripted native-command observations; never Android execution evidence."""
import unittest
import package_readiness as subject

SHA = 'a' * 64
PACKAGE = 'com.kalvoe.walkthu.indoor'
BASE = '/data/app/~~salt/pkg-salt/base.apk'
PUSHED = '/data/local/tmp/walkthu-selftest.apk'
ABSENT = {'exit': 1, 'text': ''}


class PackageControls(unittest.TestCase):
    def run_sequence(self, sequence, previous=()):
        self.calls = []
        def command(argv, label):
            self.calls.append((argv, label))
            if not sequence:
                self.fail('Unexpected command after terminal decision')
            value = sequence.pop(0)
            return value if isinstance(value, dict) else {'exit': 0, 'text': value}
        result = subject.inspect(command, PACKAGE, SHA, previous)
        self.assertEqual(sequence, [])
        return result

    def test_exact_installed_apk_skips_both_transfer_and_install(self):
        r = self.run_sequence(['Service package: found', 'package:' + BASE,
                               SHA + '  ' + BASE])
        self.assertEqual(r['install_decision'], 'skip-install')
        self.assertFalse(r['native_qualified'])
        self.assertEqual(len(self.calls), 3)

    def test_boot_or_unavailable_service_never_proves_install(self):
        r = self.run_sequence(['Service package: not found'])
        self.assertEqual(r['install_decision'], 'unknown')

    def test_failed_native_service_query_is_not_absence(self):
        with self.assertRaises(RuntimeError):
            self.run_sequence([{'exit': 1, 'text': 'Service package: not found'}])

    def test_unknown_service_output_is_not_readiness(self):
        with self.assertRaises(ValueError):
            self.run_sequence([''])

    def test_wrong_installed_bytes_must_not_be_overwritten(self):
        with self.assertRaisesRegex(ValueError, 'differs'):
            self.run_sequence(['Service package: found', 'package:' + BASE,
                               'b' * 64 + '  ' + BASE])

    def test_exact_declared_previous_owned_apk_can_request_update(self):
        r = self.run_sequence(['Service package: found', 'package:' + BASE,
                               'b' * 64 + '  ' + BASE], previous=['b' * 64])
        self.assertEqual(r['install_decision'], 'replace-known-previous-apk')
        self.assertEqual(r['previous_sha256'], 'b' * 64)
        self.assertFalse(r['native_qualified'])

    def test_unlisted_installed_apk_still_refuses_update(self):
        with self.assertRaisesRegex(ValueError, 'differs'):
            self.run_sequence(['Service package: found', 'package:' + BASE,
                               'c' * 64 + '  ' + BASE], previous=['b' * 64])

    def test_malformed_previous_allowlist_rejected_before_native_query(self):
        for previous in ['b' * 64, ['bad'], ['b' * 64] * 2, ['b' * 64] * 5]:
            with self.subTest(previous=previous), self.assertRaises(ValueError):
                self.run_sequence([], previous=previous)

    def test_hash_must_bind_actual_path(self):
        with self.assertRaisesRegex(ValueError, 'bind'):
            self.run_sequence(['Service package: found', 'package:' + BASE,
                               SHA + '  /data/app/other/base.apk'])

    def test_pending_pushed_apk_does_not_become_installed(self):
        r = self.run_sequence(['Service package: found', ABSENT, PUSHED,
                               SHA + '  ' + PUSHED])
        self.assertEqual(r['install_decision'], 'install-existing-pushed-apk')
        self.assertNotEqual(r['status'], 'installed-exact-apk-verified')

    def test_no_existing_apk_requires_actual_transfer_and_install(self):
        r = self.run_sequence(['Service package: found', ABSENT, ''])
        self.assertEqual(r['install_decision'], 'transfer-and-install')

    def test_source_defined_absent_exit1_is_distinct_from_crash(self):
        r = self.run_sequence(['Service package: found', {'exit': 1, 'text': ''}, ''])
        self.assertEqual(r['install_decision'], 'transfer-and-install')
        for exit_code in [-11, -15, 2]:
            with self.subTest(exit_code=exit_code), self.assertRaises(RuntimeError):
                self.run_sequence(['Service package: found', {'exit': exit_code, 'text': ''}])

    def test_other_pushed_bytes_do_not_qualify(self):
        r = self.run_sequence(['Service package: found', ABSENT, PUSHED,
                               'b' * 64 + '  ' + PUSHED])
        self.assertEqual(r['install_decision'], 'transfer-and-install')

    def test_installed_split_or_multiline_output_rejected(self):
        with self.assertRaisesRegex(ValueError, 'split/ambiguous'):
            self.run_sequence(['Service package: found', 'package:' + BASE + '\npackage:' + BASE])

    def test_shell_meta_and_traversal_rejected(self):
        for path in ['/data/app/../base.apk', '/data/app/pkg/$(id)/base.apk',
                     '/data/app/pkg/other.apk', '/sdcard/base.apk']:
            with self.subTest(path=path), self.assertRaises(ValueError):
                self.run_sequence(['Service package: found', 'package:' + path])

    def test_inventory_rejects_duplicate_unbounded_and_nested_paths(self):
        for text in [PUSHED + '\n' + PUSHED, '\n'.join('/data/local/tmp/%d.apk' % i for i in range(17)),
                     '/data/local/tmp/sub/test.apk']:
            with self.subTest(text=text), self.assertRaises(ValueError):
                self.run_sequence(['Service package: found', ABSENT, text])

    def test_empty_exit0_path_is_not_absence(self):
        with self.assertRaisesRegex(ValueError, 'not source-defined'):
            self.run_sequence(['Service package: found', ''])

    def test_bool_exit_and_missing_output_not_native_success(self):
        for record in [{'exit': False, 'text': 'Service package: found'}, {'exit': 0}]:
            with self.subTest(record=record), self.assertRaises(ValueError):
                self.run_sequence([record])

    def test_only_exact_terminal_install_success_is_accepted(self):
        subject.require_install_success('Performing Push Install\nSuccess\n')
        for text in ['', '1 file pushed', 'Success\nFailure [reason]',
                     'INSTALL_FAILED', 'Success pending', None]:
            with self.subTest(text=text), self.assertRaises(RuntimeError):
                subject.require_install_success(text)


if __name__ == '__main__':
    unittest.main()
