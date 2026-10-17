"""MIT. Authored source mechanics; no estimator/model/data execution."""
import hashlib
import unittest
from pathlib import Path
import prepare

class SourceControls(unittest.TestCase):
    def setUp(self):
        self.original=prepare.SOURCE.read_text()
    def test_exact_source_pin(self):
        self.assertEqual(hashlib.sha256(self.original.encode()).hexdigest(),prepare.SOURCE_SHA)
    def test_additions_reverse_to_every_original_byte(self):
        changed,blocks=prepare.transform(self.original)
        for block in blocks:changed=changed.replace(block,'')
        self.assertEqual(changed,self.original)
    def test_missing_original_anchor_refused(self):
        with self.assertRaisesRegex(ValueError,'unique-original-anchor'):
            prepare.transform(self.original.replace('  optimize();','  other();'))
    def test_duplicate_original_anchor_refused(self):
        with self.assertRaisesRegex(ValueError,'unique-original-anchor'):
            prepare.transform(self.original+'\n  optimize();\n')
    def test_original_termination_and_restore_order_remains(self):
        changed,_=prepare.transform(self.original)
        anchor='          restore();'
        self.assertLess(changed.index(anchor),changed.index('Phase::RestoreReturned'))
        self.assertLess(changed.index('Phase::RestoreReturned'),changed.index('          if (lambda > max_lambda)'))
    def test_phase_brackets_exact_call(self):
        changed,_=prepare.transform(self.original)
        self.assertLess(changed.index('Phase::FrameBegin'),changed.index('  optimize();'))
        self.assertLess(changed.index('  optimize();'),changed.index('Phase::PreMarginalize'))
        self.assertLess(changed.index('Phase::PreMarginalize'),changed.index('  marginalize(num_points_connected, lost_landmaks);'))
        self.assertLess(changed.index('  marginalize(num_points_connected, lost_landmaks);'),changed.index('Phase::PostMarginalize'))
    def test_status_from_actual_factor_and_solve(self):
        changed,_=prepare.transform(self.original)
        self.assertLess(changed.index('Eigen::LDLT<Eigen::Ref<MatX>> ldlt(H_copy);'),changed.index('Phase::Factorization'))
        self.assertLess(changed.index('Phase::Factorization'),changed.index('inc = ldlt.solve(b);'))
        self.assertLess(changed.index('inc = ldlt.solve(b);'),changed.index('Phase::Solve,'))
    def test_no_added_cost_gradient_or_rank_computation(self):
        _,blocks=prepare.transform(self.original)
        additions='\n'.join(blocks)
        for forbidden in ['computeError(', 'computeMargPriorError(', 'rcond(', 'rank(', '.norm(', 'get_dense_H_b(']:
            self.assertNotIn(forbidden,additions)
    def test_canonical_source_never_written_by_generator(self):
        text=Path(prepare.__file__).read_text()
        self.assertNotIn('SOURCE.write',text)

if __name__=='__main__':unittest.main()
