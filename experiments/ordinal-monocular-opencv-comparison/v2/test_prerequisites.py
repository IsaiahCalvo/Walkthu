"""MIT. Metadata-only actual42/SAMEA admission joins; no solver, CV or NumPy import."""
import hashlib,json,os,tempfile,unittest
from pathlib import Path
from common import prerequisite
H=Path(__file__).resolve().parent

def pin(path):
    b=path.read_bytes();return{'path':str(path),'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
class ActualPrerequisiteControls(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(dir=os.environ['COMPARISON_TEST_FIXTURE_ROOT'])
        self.root=Path(self.tmp.name);self.value=json.loads((H/'prerequisites.json').read_bytes())
    def tearDown(self):self.tmp.cleanup()
    def manifest(self):
        p=self.root/'manifest.json';p.write_text(json.dumps(self.value));return pin(p)
    def mutate(self,key,change):
        d=json.loads(Path(self.value['files'][key]['path']).read_bytes());change(d)
        p=self.root/(key+'.json');p.write_text(json.dumps(d));self.value['files'][key]=pin(p)
    def test_actual42_and_independent_sameA_chain_is_joined(self):
        r=prerequisite(pin(H/'prerequisites.json'))
        self.assertIs(r['actual42_controls_verified'],True);self.assertIs(r['independent_SAMEA_verified'],True)
    def test_old37_count_cannot_be_called42(self):
        self.mutate('worker',lambda d:d.update(authored_tests=37))
        with self.assertRaisesRegex(ValueError,'actual42-worker'):prerequisite(self.manifest())
    def test_false_actual_source_postguard_refused(self):
        self.mutate('worker',lambda d:d.update(source_post_held=False))
        with self.assertRaisesRegex(ValueError,'actual42-worker'):prerequisite(self.manifest())
    def test_known_live_owner_not_proved_absent_refused(self):
        self.mutate('tool',lambda d:d['known_live_identity_post_absence'].update({next(iter(d['known_live_identity_post_absence'])):False}))
        with self.assertRaisesRegex(ValueError,'known-owned'):prerequisite(self.manifest())
    def test_failed_sameA_active_factor_cannot_admit_thin_solver(self):
        self.mutate('sameA_metrics',lambda d:d.update(active_checks_under_original_gate=False))
        with self.assertRaisesRegex(ValueError,'SAMEA-active'):prerequisite(self.manifest())
    def test_looser_sameA_arithmetic_gate_cannot_be_substituted(self):
        self.mutate('sameA_metrics',lambda d:d.update(original_arithmetic_gate=1e-3))
        with self.assertRaisesRegex(ValueError,'SAMEA-active'):prerequisite(self.manifest())
if __name__=='__main__':unittest.main(verbosity=2)
