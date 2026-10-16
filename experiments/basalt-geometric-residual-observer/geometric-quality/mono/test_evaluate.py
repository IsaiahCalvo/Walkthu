"""MIT. Actual comparison accounting, no estimator substitute or public rows."""
import json
from pathlib import Path
import tempfile
import unittest
from evaluate import compare,rows

class Accounting(unittest.TestCase):
    def pair(self,a,b):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        left=Path(self.temp.name)/'left';right=Path(self.temp.name)/'right'
        for p,value in ((left,a),(right,b)):p.write_text(''.join(json.dumps(row)+'\n' for row in value))
        return compare(left,right)
    def row(self):
        return {'output':{'position':[0.,1.,2.],'quaternion_wxyz':[1.,0.,0.,0.],'target_ns':'9007199254740993','capture_id':'0','consumed_imu_ns':'9007199254740994','source_clock':'test','clock_epoch':'1','frame_epoch':'test','revision':0},'provider':{'state':'candidate'}}
    def test_quaternion_sign_is_same_rotation(self):
        a=self.row();b=self.row();b['output']['quaternion_wxyz']=[-1.,0.,0.,0.]
        value=self.pair([a],[b]);self.assertEqual(value['exact_pose_pairs'],1);self.assertEqual(value['finite_pose_pairs'],1)
        self.assertFalse(value['physical_parity_or_accuracy_qualification'])
    def test_missing_rows_and_mismatch_remain_in_counts(self):
        a=self.row();b=self.row();b['output']['target_ns']='9007199254740992'
        value=self.pair([a,a],[b]);self.assertEqual(value['missing'],1);self.assertEqual(value['source_identity_mismatches'],1)
    def test_provider_mismatch_not_hidden_by_equal_poses(self):
        a=self.row();b=self.row();b['provider']['state']='lost'
        value=self.pair([a],[b]);self.assertEqual(value['exact_pose_pairs'],1);self.assertEqual(value['provider_state_mismatches'],1)
    def test_truncated_output_is_not_a_completed_row(self):
        with tempfile.TemporaryDirectory() as temp:
            p=Path(temp)/'row';p.write_text(json.dumps(self.row()))
            with self.assertRaisesRegex(ValueError,'complete emitted'):list(rows(p))

if __name__=='__main__':unittest.main()
