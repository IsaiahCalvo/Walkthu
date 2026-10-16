"""Authored diagnostic completeness never becomes a tracking qualification."""
import copy,importlib.util,unittest
from pathlib import Path
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('walkthu_support_analyze',HERE/'analyze.py')
a=importlib.util.module_from_spec(spec);spec.loader.exec_module(a)


def packet(target=2):
    graph={'observation_keys':[{'internal_lmdb_id':42}],'unique_associated_ids':1}
    return {'target_ns':target,'finite':True,'synthetic_support_eligible':True,'native_qualified_position':False,
        'observer_session_id':'session','source_clock':'authored-shared-nanoseconds','clock_epoch':'authored-clock-1','frame_epoch':'authored-initial-imu-world-1',
        'revision':0,'consumed_imu_ns':target+3,'emission_steady_ns':10,'receipt_steady_ns':20,
        'source_support_observer':{'available':True,'metadata_complete':True,'target_ns':target,
            'local_instance_epoch':1,'source_emission_revision':0,'consumed_raw_imu_ns':target+3,
            'emission_steady_ns':11,'graph_before':copy.deepcopy(graph),'graph_after':copy.deepcopy(graph),
            'optimizer_begin':{'attempted':True},'optimizer_finish':{'converged':True},
            'linearizations':[{'linearization_error':1.0}],
            'geometric_inlier_verification':None,'visual_observability':None,'same_world_recovery_qualification':None,'native_qualified_position':False}}


class DiagnosticTests(unittest.TestCase):
    def test_complete_converged_graph_still_unqualified(self):
        row=packet();before=copy.deepcopy(row);result=a.summarize([row],[2],'session')
        self.assertEqual(row,before)
        self.assertEqual(result['metadata_complete'],1)
        self.assertEqual(result['optimizer_converged'],1)
        self.assertFalse(result['same_world_recovery_qualification_available'])
        self.assertFalse(result['geometric_inlier_verification_available'])
        self.assertEqual(result['native_qualified_positions'],0)

    def test_missing_source_denominator_and_callback_packet_remain_unknown(self):
        row=packet();row['source_support_observer']={'available':False,'metadata_complete':False}
        result=a.summarize([row],[2,3,4],'session')
        self.assertEqual(result['missing_output_queries'],2)
        self.assertEqual(result['observer_available'],0)
        self.assertEqual(result['pretriangulation_unique_associated_software_ids']['unknown_count'],3)

    def test_forbidden_qualification_and_clock_mismatch_are_not_hidden(self):
        row=packet();row['source_support_observer']['visual_observability']='pretend-known'
        row['source_support_observer']['consumed_raw_imu_ns']=8
        result=a.summarize([row],[2],'session')
        self.assertEqual(result['source_clock_frame_or_qualification_violations'],1)
        self.assertEqual(result['observer_legacy_clock_conflicts'],1)

    def test_exact_source_coverage_rejects_duplicate_missing_and_wrong_order(self):
        result=a.summarize([packet(2),packet(2)],[2,3],'session')
        self.assertEqual(result['missing_output_queries'],1)
        self.assertEqual(result['duplicate_target_outputs'],1)
        self.assertFalse(result['exact_ordered_target_coverage'])
        self.assertFalse(a.summarize([packet(3),packet(2)],[2,3],'session')['exact_ordered_target_coverage'])

    def test_boolean_revisions_and_clock_types_do_not_alias_zero_integer(self):
        for field in ['source_emission_revision','consumed_raw_imu_ns','emission_steady_ns']:
            row=packet();row['source_support_observer'][field]=False
            result=a.summarize([row],[2],'session')
            self.assertGreater(result['observer_emission_revised_or_unknown']+result['observer_legacy_clock_conflicts'],0)
        for field in ['revision','consumed_imu_ns','emission_steady_ns','receipt_steady_ns']:
            row=packet();row[field]=False
            self.assertEqual(a.summarize([row],[2],'session')['observer_legacy_clock_conflicts'],1)
        row=packet();row['source_support_observer']['consumed_raw_imu_ns']=1;row['consumed_imu_ns']=1
        self.assertEqual(a.summarize([row],[2],'session')['observer_legacy_clock_conflicts'],1)

if __name__=='__main__':unittest.main()
