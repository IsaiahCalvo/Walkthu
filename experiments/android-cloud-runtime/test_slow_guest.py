"""Authored orchestration controls only, no Android/ADB/root/boot execution."""
import unittest

from slow_guest import prepare_timeout


class SlowGuestControls(unittest.TestCase):
    def execute(self, **changes):
        values = {'original-property': '', 'build-type': 'userdebug', 'debuggable': '1',
            'actual-root-uid': '0', 'zygote-before': 'running', 'zygote-stopped': 'stopped',
            'recheck-property': '', 'property-readback': '20', 'zygote-restarted': 'running'}
        values.update(changes)
        self.calls = []
        def command(argv, label, timeout_seconds):
            self.calls.append((argv, label, timeout_seconds))
            value = values.get(label.removeprefix('slow-guest-'), '')
            if isinstance(value, Exception):
                raise value
            return value
        return prepare_timeout(command, ['authored-adb-no-native-tool'], 20)

    def test_conditional_order_is_observed_metadata_not_boot_or_Java_value_proof(self):
        result = self.execute()
        self.assertEqual(result['status'], 'conditional-override-observed')
        self.assertTrue(result['zygote_restart_observed'])
        self.assertEqual(result['boot_or_Worker_qualification'], 'unknown')
        self.assertFalse(result['native_qualified'])
        labels = [x[1] for x in self.calls]
        self.assertLess(labels.index('slow-guest-actual-root-uid'), labels.index('slow-guest-stop-zygote'))
        self.assertLess(labels.index('slow-guest-property-readback'), labels.index('slow-guest-always-start-zygote'))

    def test_existing_readonly_property_not_overwritten(self):
        for value in ('1', '20', 'unverified-source-text'):
            result = self.execute(**{'original-property': value})
            self.assertEqual(result['status'], 'existing-requested-multiplier-observed' if value == '20' else 'unknown')
            self.assertEqual(len(self.calls), 1)

    def test_unconfirmed_debug_or_root_never_stops_zygote(self):
        for changes in ({'build-type': 'user'}, {'debuggable': '0'}, {'actual-root-uid': '2000'},
                        {'adb-root': RuntimeError('authored denied')}):
            with self.subTest(changes=changes):
                result = self.execute(**changes)
                self.assertEqual(result['status'], 'unknown')
                self.assertFalse(any('stop-zygote' in x[1] for x in self.calls))

    def test_stop_failure_or_property_race_never_sets_property_and_always_restarts(self):
        for changes in ({'zygote-stopped': 'running'}, {'recheck-property': '1'},
                        {'stop-zygote': RuntimeError('authored failure')}):
            with self.subTest(changes=changes):
                result = self.execute(**changes)
                self.assertEqual(result['status'], 'unknown')
                self.assertFalse(any('set-new-property' in x[1] for x in self.calls))
                self.assertTrue(result['zygote_restart_observed'])

    def test_set_denial_or_wrong_readback_does_not_promote(self):
        for changes in ({'set-new-property': RuntimeError('denied')}, {'property-readback': '1'}):
            with self.subTest(changes=changes):
                result = self.execute(**changes)
                self.assertEqual(result['status'], 'unknown')
                self.assertTrue(result['zygote_restart_observed'])

    def test_unconfirmed_restart_fails_even_after_correct_property_readback(self):
        for changes in ({'zygote-restarted': 'stopped'}, {'always-start-zygote': RuntimeError('failed')}):
            result = self.execute(**changes)
            self.assertEqual(result['status'], 'failed')
            self.assertFalse(result['zygote_restart_observed'])

    def test_invalid_fixed_configuration_rejected_without_commands(self):
        for multiplier in (True, 1, 101, 2.5):
            with self.subTest(multiplier=multiplier), self.assertRaises(ValueError):
                prepare_timeout(lambda *args: self.fail('Unexpected command'), [], multiplier)


if __name__ == '__main__':
    unittest.main()
