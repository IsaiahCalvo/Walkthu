import unittest
from dataclasses import replace
from eligibility import SourceFacts,assess


class RightsControls(unittest.TestCase):
    def test_software_license_is_not_data_grant(self):
        self.assertFalse(assess(SourceFacts(dataset_license='CC-BY-4.0',anonymous_small_artifact=True))['may_acquire'])

    def test_noncommercial_data_is_rejected(self):
        self.assertFalse(assess(SourceFacts(explicit_dataset_grant=True,dataset_license='CC-BY-NC-4.0',anonymous_small_artifact=True))['may_acquire'])

    def test_hapt_style_conflict_blocks_acquisition(self):
        self.assertFalse(assess(SourceFacts(explicit_dataset_grant=True,dataset_license='CC-BY-4.0',contradictory_terms=True,anonymous_small_artifact=True))['may_acquire'])

    def test_nominal_grid_never_passes_native_calibration(self):
        facts=SourceFacts(True,'CC-BY-4.0',False,True,True,True,True)
        r=assess(facts)
        self.assertTrue(r['may_acquire']);self.assertTrue(r['conditional_provided_grid_audit'])
        self.assertFalse(r['strict_qualified']);self.assertFalse(r['qualified_relocation'])

    def test_database_share_alike_does_not_prove_sensor_reference_eligibility(self):
        facts=SourceFacts(True,'ODbL-1.0+DbCL-1.0')
        r=assess(facts)
        self.assertTrue(r['data_rights_commercial_compatible'])
        self.assertFalse(r['may_acquire']);self.assertFalse(r['strict_qualified'])

    def test_self_labeled_pose_cannot_clear_reference_gate(self):
        facts=SourceFacts(True,'CC-BY-4.0',False,True,True,False,True,True,True)
        self.assertFalse(assess(facts)['conditional_provided_grid_audit'])
        self.assertFalse(assess(facts)['strict_qualified'])


if __name__=='__main__':unittest.main()
