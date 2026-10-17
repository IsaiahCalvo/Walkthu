"""MIT. Eight metadata-only refusal controls; imports no numerical package or solver."""
import hashlib,json,os,tempfile,unittest
from pathlib import Path
from common import inputs,pnp_prerequisite
class InputControls(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(dir=os.environ['COMPARISON_TEST_FIXTURE_ROOT']);self.out=Path(self.tmp.name)
        self.data={'schema':'walkthu-sealed-authored-fixed-map-pnp-pairs/v1','cases':[{'id':'authored-'+str(j),'model':{'width':640,'height':480,'K':[400,0,320,0,410,240,0,0,1]},'pairs':[{'id':i,'world':[float(i),0.,6.],'image':[float(i),1.]}for i in range(60)]}for j in range(11)]}
    def tearDown(self):self.tmp.cleanup()
    def seal(self):
        b=json.dumps(self.data).encode();(self.out/'inputs.json').write_bytes(b);(self.out/'input-seal.json').write_text(json.dumps({'inputs':{'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}}))
    def test_complete11_by60_map_image_metadata_retained(self):
        self.seal();d,_=inputs(self.out);self.assertEqual(sum(len(v['pairs'])for v in d['cases']),660)
        source=Path(__file__).resolve().parent;plan=json.loads((source/'plan.json').read_bytes())
        actual=pnp_prerequisite(plan['prerequisiteManifest'],plan)
        self.assertEqual(actual['PnP34']['role'],'fixed-map-PnP34-controls')
    def test_missing_map_observation_cannot_shrink_denominator(self):
        self.data['cases'][0]['pairs'].pop();self.seal()
        with self.assertRaises(ValueError):inputs(self.out)
    def test_duplicate_map_id_refused(self):
        self.data['cases'][0]['pairs'][1]['id']=0;self.seal()
        with self.assertRaisesRegex(ValueError,'identity'):inputs(self.out)
    def test_wrong_K_cannot_be_a_matched_comparison(self):
        self.data['cases'][0]['model']['K'][0]=401;self.seal()
        with self.assertRaisesRegex(ValueError,'same-K'):inputs(self.out)
    def test_nonfinite_world_coordinate_refused(self):
        self.data['cases'][0]['pairs'][0]['world'][0]=float('nan');self.seal()
        with self.assertRaisesRegex(ValueError,'finite'):inputs(self.out)
    def test_mutated_input_cannot_reuse_seal(self):
        self.seal();(self.out/'inputs.json').write_text('{}')
        with self.assertRaisesRegex(ValueError,'byte-pin'):inputs(self.out)
    def meta(self,v):
        b=json.dumps(v).encode();p=self.out/'future.json';p.write_bytes(b);return{'path':str(p),'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
    def test_future34_and_scene_NULL_cannot_qualify(self):
        p=self.meta({'schema':'walkthu-fixed-map-pnp-reference-prerequisites/v1','proofs':{'base42_SAMEA':None,'bootstrapScene':None,'PnP34':None}})
        with self.assertRaisesRegex(ValueError,'NULL'):pnp_prerequisite(p)
    def test_plan_or_passed_boolean_cannot_replace_actual_proofs(self):
        p=self.meta({'status':'passed','tests':27,'verified':True})
        with self.assertRaisesRegex(ValueError,'proof-missing'):pnp_prerequisite(p)
if __name__=='__main__':unittest.main(verbosity=2)
