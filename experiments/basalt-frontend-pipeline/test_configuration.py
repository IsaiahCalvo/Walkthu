"""MIT. Authored controls for exact single-resource-field mutation, not tracking."""
import json
from pathlib import Path
import unittest
from configuration import sixteen_attempt_variant, ORIGINAL_SHA256, sha, KEY

SOURCE = Path('/workspace/scratch/basalt-runtime-external/source/data/tumvi_512_config.json')


class IterationBudget(unittest.TestCase):
    def test_exact_original_configuration_has_eight_inclusive_opportunities(self):
        data = SOURCE.read_bytes()
        self.assertEqual(sha(data), ORIGINAL_SHA256)
        original = json.loads(data)['value0'][KEY]
        self.assertEqual(original, 7)
        self.assertEqual(list(range(original+1)), list(range(8)))

    def test_variant_changes_only_one_field_and_no_other_bytes(self):
        data = SOURCE.read_bytes()
        variant = sixteen_attempt_variant(data)
        expected = json.loads(data)
        expected['value0'][KEY] = 15
        self.assertEqual(json.loads(variant), expected)
        self.assertEqual(variant.replace(b'"config.vio_max_iterations": 15', b'"config.vio_max_iterations": 7'), data)
        self.assertEqual(len(data)+1, len(variant))

    def test_sixteen_attempts_use_index_fifteen_not_sixteen(self):
        value = json.loads(sixteen_attempt_variant(SOURCE.read_bytes()))['value0'][KEY]
        self.assertEqual(value, 15)
        self.assertEqual(len(range(value+1)), 16)
        self.assertEqual(len(range(16+1)), 17)

    def test_different_config_repeated_mutation_and_nonbytes_fail_closed(self):
        data = SOURCE.read_bytes()
        for value in [data+b' ', data.replace(b'"config.vio_max_iterations": 7', b'"config.vio_max_iterations": 8'), sixteen_attempt_variant(data), '{}', b'{}']:
            with self.assertRaises(ValueError):
                sixteen_attempt_variant(value)


if __name__ == '__main__':
    unittest.main()
