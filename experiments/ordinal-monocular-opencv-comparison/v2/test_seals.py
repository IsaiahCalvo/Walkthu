"""MIT. Authored metadata refusal controls only; imports no solver/CV/NumPy."""
import hashlib
import json
import os
from pathlib import Path
import tempfile
import unittest
from common import inputs, pinned, prerequisite


class SealControls(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(dir=os.environ['COMPARISON_TEST_FIXTURE_ROOT'])
        self.output = Path(self.temporary.name)
        model = {'width':640, 'height':480, 'K':[400,0,320,0,410,240,0,0,1]}
        self.value = {'schema':'walkthu-sealed-ordinal-pairs/v1', 'cases':[
            {'id':'authored-'+str(n), 'model':model, 'pairs':[
                {'id':i, 'a':[float(i),0.], 'b':[float(i),1.]} for i in range(60)]}
            for n in range(10)]}

    def tearDown(self): self.temporary.cleanup()

    def put(self):
        # Deliberately allowsNaN only in this hostile-authored schema control.
        body = json.dumps(self.value).encode(); (self.output/'inputs.json').write_bytes(body)
        (self.output/'input-seal.json').write_text(json.dumps({'inputs':{
            'bytes':len(body), 'sha256':hashlib.sha256(body).hexdigest()}}))

    def test_exact_all600_metadata_points_retained(self):
        self.put(); doc, _ = inputs(self.output)
        self.assertEqual(sum(len(c['pairs']) for c in doc['cases']), 600)

    def test_omitted_pair_cannot_become_valid_comparison_subset(self):
        self.value['cases'][0]['pairs'].pop(); self.put()
        with self.assertRaises(ValueError): inputs(self.output)

    def test_duplicate_feature_identity_refused(self):
        self.value['cases'][0]['pairs'][1]['id']=0; self.put()
        with self.assertRaisesRegex(ValueError,'identity'): inputs(self.output)

    def test_changed_intrinsics_refused(self):
        self.value['cases'][0]['model']['K']=[401,0,320,0,410,240,0,0,1]; self.put()
        with self.assertRaisesRegex(ValueError,'fixture-K'): inputs(self.output)

    def test_nonfinite_correspondence_refused(self):
        self.value['cases'][0]['pairs'][0]['a'][0]=float('nan'); self.put()
        with self.assertRaisesRegex(ValueError,'finite'): inputs(self.output)

    def test_changed_body_cannot_reuse_seal(self):
        self.put(); (self.output/'inputs.json').write_text('{}')
        with self.assertRaisesRegex(ValueError,'byte-pin'): inputs(self.output)

    def metadata(self, name, value):
        path=self.output/name; body=json.dumps(value).encode(); path.write_bytes(body)
        return {'path':str(path),'bytes':len(body),'sha256':hashlib.sha256(body).hexdigest()}

    def test_unrun_prerequisite_refused_before_solver_import(self):
        pin=self.metadata('pending.json',{'schema':'walkthu-scene-v2-source-bound-prerequisites/v1','status':'UNRUN'})
        with self.assertRaisesRegex(ValueError,'prerequisite'): prerequisite(pin)

    def test_worker_boolean_without_actual_TAP_owner_tool_refused(self):
        pin=self.metadata('fabricated.json',{'schema':'walkthu-scene-v2-source-bound-prerequisites/v1',
            'status':'actual-proofs-bound-external-root-lease-required','files':{'worker':{'status':'passed','authored_tests':37}}})
        with self.assertRaisesRegex(ValueError,'complete-prerequisite'): prerequisite(pin)


if __name__ == '__main__': unittest.main(verbosity=2)
