"""MIT. Authored provenance/admission controls before any real target pose/GT."""
import copy
import unittest
import target_score as score

def rows():
    result=[]
    for i in range(4):
        source=str(i*10_000_000);available=str(i*10_000_000+1_000_000)
        result.append({'input':{'source_ns':source,'source_camera_index':i,'source_image_sha256':'a'*64,'transformed_pixels_sha256':'b'*64,'imu':[{'source_ns':available,'source_csv_ordinal':i,'accel':[0,0,9.81],'gyro':[0,0,0],'accel_unit':'m/s2','gyro_unit':'rad/s','source_vector_frame':'TUMVI-author-corrected-IMU-coordinate-frame'}],'available_source_ns':available},'output':{'consumed_imu_ns':available,'maximum_consumed_imu_gap_ns':'5000000'}})
    return result

def admission():
    cases={}
    for name,count in [('nominal',201),('prefix',101),('empty',1),('frozen',2)]:
        cases[name]={'expected':count,'completed':count,'missing':0,'strictLocalCleanup':True,'browserClosed':True,'shutdown':{'workerTerminated':True,'pending':False},'pageErrors':[],'status':'failed'if name in('nominal','prefix')else'passed','error':'unchanged-ui-heartbeat-gate'if name in('nominal','prefix')else None,'emitted':count,'sourceRejected':0 if name in('nominal','prefix')else 1,'candidates':count-33 if name in('nominal','prefix')else 0}
    return {'status':'failed','exit_code':1,'action':'browser','pre_guard_passed':True,'post_guard_passed':True,'remaining_owned':[],'group_absent':True,'nativeQualified':False,'numericalParity':'failed','browser':{'status':'failed','completed':305,'unknown':0,'expectedTransactions':305,'numericalParity':'failed','causalPrefix':{'passed':True,'exact':101},'cases':cases}},{'status':'failed','exit_code':1,'group_absent':True,'adopted_cleanup':{'remaining_owned_children':[]},'complete_process_wall_s':138}
class TargetControls(unittest.TestCase):
    def test_same_raw_inputs_ignore_only_header_shape_extras(self):
        a=rows();b=copy.deepcopy(a)
        for row in b:row['input'].update(width=320,height=240,bytes=76800,control='nominal')
        self.assertEqual(score.processing(a,score.PROFILE,4),score.processing(b,score.PROFILE,4))
    def test_pixel_digest_mismatch_disables_comparison(self):
        a=rows();b=copy.deepcopy(a);b[2]['input']['transformed_pixels_sha256']='c'*64
        g=score.comparison_gate({'target168':score.processing(a,score.PROFILE,4),'native168':score.processing(b,score.PROFILE,4)});self.assertEqual(g['status'],'unsupported-processing-input-mismatch');self.assertFalse(g['affine_or_pose_parity_inferred'])
    def test_exact_raw_imu_digest_mismatch_disables_comparison(self):
        a=rows();b=copy.deepcopy(a);b[1]['input']['imu'][0]['gyro'][0]=.001
        self.assertNotEqual(score.processing(a,score.PROFILE,4)['processing_input_sha256'],score.processing(b,score.PROFILE,4)['processing_input_sha256'])
    def test_calibration_config_digest_mismatch_disables_comparison(self):
        a=score.processing(rows(),score.PROFILE,4);b=score.processing(rows(),{**score.PROFILE,'config_sha256':'c'*64},4)
        self.assertFalse(score.comparison_gate({'target168':a,'js125':b})['all_three_exact_processing_inputs_equal'])
    def test_unknown_or_malformed_clock_lineage_rejected(self):
        for key,value in [('source_ns','01'),('source_camera_index',True),('available_source_ns','0')]:
            a=rows();a[0]['input'][key]=value
            with self.assertRaises(ValueError):score.processing(a,score.PROFILE,4)
        a=rows();a[2]['input']['imu'][0]['source_csv_ordinal']=True
        with self.assertRaises(ValueError):score.processing(a,score.PROFILE,4)
    def test_consumed_beyond_actual_input_watermark_rejected(self):
        a=rows();score.validate_watermarks(a);a[2]['output']['consumed_imu_ns']='22000000'
        with self.assertRaises(ValueError):score.validate_watermarks(a)
    def test_failed_ui_explicit_diagnostic_scope_does_not_flip_runtime(self):
        r,o=admission();a=score.admit_failed_diagnostic(r,o);self.assertEqual(a['whole_runtime_status'],'failed');self.assertFalse(a['reclassified_as_runtime_pass']);self.assertEqual(r['status'],'failed')
    def test_partial_other_failure_or_unknown_cleanup_rejected(self):
        for edit in [lambda r,o:r['browser'].update(completed=304),lambda r,o:r['browser']['cases']['nominal'].update(error='runtime-crash'),lambda r,o:o['adopted_cleanup'].update(remaining_owned_children=[2]),lambda r,o:r.update(post_guard_passed=False)]:
            r,o=admission();edit(r,o)
            with self.assertRaises(ValueError):score.admit_failed_diagnostic(r,o)
