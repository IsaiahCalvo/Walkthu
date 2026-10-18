"""Authored cgroup samples only; no machine reads or subprocesses."""
import unittest
from memory_accounting import decode_snapshot, MemoryEvidence


def sample(**updates):
    fields = dict(anon=100, shmem=200, kernel=30, file=1000,
                  file_dirty=10, file_writeback=5, unevictable=7, pgfault=123)
    fields.update(updates)
    return decode_snapshot('1500\n', ''.join(f'{k} {v}\n' for k, v in fields.items()))


class MemoryAccountingControls(unittest.TestCase):
    def test_conservative_sum_includes_protected_fields(self):
        self.assertEqual(sample()['conservativeAccountedBytes'], 352)

    def test_file_cache_does_not_reduce_sum(self):
        self.assertEqual(sample(file=999999)['conservativeAccountedBytes'], 352)
        self.assertEqual(sample(file=0)['conservativeAccountedBytes'], 352)

    def test_raw_current_and_full_unknown_stat_fields_survive(self):
        value = sample(extra_future_field=987)
        self.assertEqual(value['memoryCurrentBytes'], 1500)
        self.assertEqual(value['memoryStatBytesAndCounters']['extra_future_field'], 987)
        self.assertEqual(value['memoryStatBytesAndCounters']['pgfault'], 123)

    def test_cache_estimate_is_labelled_unguaranteed_and_nonnegative(self):
        key = 'potentiallyReclaimableNonShmemFileBytesUnguaranteed'
        self.assertEqual(sample()[key], 778)
        self.assertEqual(sample(file=1)[key], 0)

    def test_missing_required_field_is_rejected(self):
        with self.assertRaises(ValueError):
            decode_snapshot('1', 'anon 1\nshmem 0\nkernel 0\nfile 0\n')

    def test_negative_field_or_current_is_rejected(self):
        with self.assertRaises(ValueError):
            sample(file_dirty=-1)
        with self.assertRaises(ValueError):
            decode_snapshot('-1', '')

    def test_bounded_evidence_preserves_before_latest_peak_and_field_ranges(self):
        first, peak, last = sample(), sample(anon=500, extra=40), sample(anon=50, extra=60)
        evidence = MemoryEvidence(first)
        evidence.observe(peak)
        evidence.observe(last)
        receipt = evidence.receipt()
        self.assertEqual(receipt['sampleCount'], 3)
        self.assertEqual(receipt['before'], first)
        self.assertEqual(receipt['latest'], last)
        self.assertEqual(receipt['peakAccounted'], peak)
        self.assertEqual(receipt['memoryStatSampledRanges']['anon'], {'minimum':50,'maximum':500})
        self.assertEqual(receipt['memoryStatSampledRanges']['extra'], {'minimum':40,'maximum':60})


if __name__ == '__main__':
    unittest.main()
