"""MIT. AUTHORED pure mutations, never genuine Android or a publication input."""
import base64
import copy
import json
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from level1_audit import audit,parse,sha,same


def encode(j): return json.dumps(j,separators=(',',':'))


def authored():
    cal,bconfig=b'authored-calibration',b'authored-config'
    declaration=dict(source_clock='authored-source',clock_epoch='authored-clock',frame_epoch='authored-frame',
        source_vector_frame='authored-vectors',image_processing_identity='authored-processing',
        processing_implementation_sha256='a'*64,profile_restart_key='authored-profile',calibration_sha256=sha(cal),config_sha256=sha(bconfig))
    expected=dict(artifact_sha256='b'*64,runtime_sha256='c'*64,source_receipt_sha256='d'*64,facade_sha256='e'*64,
        case_sha256='f'*64,model=dict(calibration_sha256=sha(cal),config_sha256=sha(bconfig)))
    context=dict(declaration,schema='walkthu-owned-native-model-context/v1',trust_boundary='owned-native-process-verified-model-copies',process_id=1234,artifact_sha256=expected['artifact_sha256'],owner_token='1'*32,native_qualified=False,
        physical_accuracy=None,sensor_to_host_mapping=None,camera_imu_mapping_qualification=None,private_service_process_attestation=None,processing_qualification=None)
    registered=dict(contract='basalt-trial-continuity-registration-v1',complete=True,physical_same_world=None,frame_sequence_at_registration=0,initialization_count=1,world_establishment_count=0,handle=1,restart_key='authored-frame:1',context={k:declaration[k] for k in ('calibration_sha256','config_sha256','image_processing_identity')},**{k:declaration[k] for k in ('source_clock','clock_epoch','frame_epoch')},**{k:'1' for k in ('engine_generation','source_owned_engine_generation','observer_local_instance_epoch','diagnostic_owner_epoch','world_generation')})
    frames=[]; records=[]
    def record(kind,value): records.append(dict(kind=kind,value=value))
    def native(operation,value):
        raw=encode(value); record('native-original',dict(operation=operation,reply_utf8=raw,reply_sha256=sha(raw.encode()),host_before_ns='1',host_after_ns='2'))
    record('authored-reader-controls-not-native-proof',{'rejected':15})
    loaded=dict(api=35,ABI='x86_64',Service_or_Binder_exercised=False,source_receipt_sha256=expected['source_receipt_sha256'],facade_sha256=expected['facade_sha256'],process_id=1234)
    for key,name,digest,size in [('library','libwalkthu_basalt_batch_v2.so',expected['artifact_sha256'],1930408),('runtime','libc++_shared.so',expected['runtime_sha256'],1617608)]:
        loaded[key]=dict(path='/data/app/authored/lib/x86_64/'+name,sha256=digest,bytes=size,mode=0o100644,device=1,inode=1,modified_seconds=1,scope='extracted-regular-readonly-file-not-mapped-page-attestation')
    record('loaded-extracted-identities',loaded)
    native('creation',dict(status='created',native_runtime_contract='walkthu-native-jni-batch/v2',fresh_private_service_process_required=True,native_context=context,continuity_registration=registered,handle=1))
    for i in range(8):
        target=str(100+i*10); consumed=str(int(target)+1); capture='authored-'+str(i)
        common=dict(sourceClock=declaration['source_clock'],clockEpoch=declaration['clock_epoch'],frameEpoch=declaration['frame_epoch'])
        gray=bytes([i])*4096; digest=sha(gray)
        submit=dict(common,ordinal=str(i),sourceNs=target,captureId=capture,width=64,height=64,rowStride=64,grayBase64=base64.b64encode(gray).decode(),sourceValid=True,sourceProvenance={'authored':True},pairedGridSourceNs=[target],accelGyro=[0]*6)
        pump=dict(common,pairedGridSourceNs=[consumed],accelGyro=[0]*6)
        output=dict(target_ns=target,capture_id=capture,consumed_imu_ns=consumed)
        frames.append(dict(submit=submit,pump=pump,expected=output))
        record('independent-pre-submit-input',dict(ordinal=i,source_ns=target,capture_id=capture,packed_gray_sha256=digest,source_provenance=submit['sourceProvenance']))
        affine='[[0,[1,0,0,1,2,3]]]'
        w=dict(schema='walkthu-native-prebackend-frontend-witness/v2',phase='after-frontend-before-backend-camera-enqueue',native_context=context,registration=registered,source_ns=target,capture_id=capture,ordinal=i,resolution=[64,64],source_row_stride=64,source_valid=True,owned_gray_layout='packed-row-major-original-row-order',owned_gray_bytes=4096,owned_gray_sha256=digest,affine_layout='Eigen-SE2-2x3-column-major; xy indices4,5',affines_utf8=affine,affines_sha256=sha(affine.encode()),camera_keys=[[0]],frontend_and_backend_artifact_sha256=expected['artifact_sha256'],source_artifact_scope='same-loaded-ELF-file-image; exact-source-closure-in-separate-build-receipt',native_qualified=False,physical_accuracy=None)
        body=encode(w); wrapper=dict(body_utf8=body,sha256=sha(body.encode()))
        native('submit',dict(protocol='walkthu-native-jni-batch/v2',backend_reply={'status':'waiting-imu'},frontend_witness=wrapper))
        c=dict(registered,contract='basalt-trial-continuity-v1',registration=registered,world_establishment_count=1,source_emission_revision=0,phase='sealed-post-optimize-and-marginalize-emission',frame_sequence=str(i+1),physical_accuracy=None,provider_recovery_authorized=False,target_ns=target,consumed_raw_imu_ns=consumed)
        observer=dict(local_instance_epoch='1',reactor_handle=1,target_ns=target,consumed_raw_imu_ns=consumed,**{k:declaration[k] for k in ('source_clock','clock_epoch','frame_epoch')})
        d=dict(output,native_context=context,finite=True,revision=0,emission_steady_ns=str(i*2+1),receipt_steady_ns=str(i*2+2),native_qualified_position=False,sensor_to_host_mapping=None,physical_up_qualification=None,solver_continuity=c,source_support_observer=observer,current_observation_reprojection={'diagnostic_owner_epoch':'1'},**{k:declaration[k] for k in ('source_clock','clock_epoch','frame_epoch')})
        native('pump',dict(protocol='walkthu-native-jni-batch/v2',backend_reply=dict(status='emitted',diagnostic_output=d),frontend_witness=wrapper))
    retired=dict(contract='basalt-trial-continuity-retirement-v1',retired=True,complete=True,eof_finished=True,pending_camera_discarded=False,registration=registered,initialization_count=1,world_establishment_count=1,engine_generation='1',source_owned_engine_generation='1',last_frame_sequence='8',last_target_ns=frames[-1]['expected']['target_ns'],physical_same_world=None,provider_recovery_authorized=False)
    native('close',dict(status='destroyed',continuity_retirement=retired))
    fixture=dict(schema='walkthu-android-public8-smoke/v1',case_sha256=expected['case_sha256'],create=dict(declaration=declaration,calibrationBase64=base64.b64encode(cal).decode(),configBase64=base64.b64encode(bconfig).decode()),frames=frames)
    return records,fixture,expected


class Controls(unittest.TestCase):
    def setUp(self): self.records,self.fixture,self.expected=authored()
    def audit(self): return audit(('\n'.join(encode(r) for r in self.records)+'\n').encode(),self.fixture,self.expected)
    def native(self,index,mutate):
        value=self.records[index]['value']; raw=parse(value['reply_utf8']); mutate(raw); value['reply_utf8']=encode(raw); value['reply_sha256']=sha(value['reply_utf8'].encode())
    def test_authored_baseline_only(self): self.assertEqual(self.audit()['jni_calls'],19)
    def test_actual_API_identity_is_required(self):
        self.assertEqual(self.audit()['android_api'],35)
        del self.records[1]['value']['api']
        with self.assertRaises(KeyError): self.audit()
    def test_original_reply_digest_reject(self):
        self.records[2]['value']['reply_sha256']='0'*64
        with self.assertRaises(ValueError): self.audit()
    def test_reinitialized_world_reject(self):
        self.native(5,lambda x:x['backend_reply']['diagnostic_output']['solver_continuity'].update(initialization_count=2))
        with self.assertRaises(ValueError): self.audit()
    def test_fractional_world_count_reject(self):
        self.native(5,lambda x:x['backend_reply']['diagnostic_output']['solver_continuity'].update(world_establishment_count=1.0))
        with self.assertRaises(ValueError): self.audit()
    def test_numeric_generation_reject(self):
        self.native(5,lambda x:x['backend_reply']['diagnostic_output']['solver_continuity'].update(engine_generation=1))
        with self.assertRaises(ValueError): self.audit()
    def test_foreign_consumption_reject(self):
        self.native(5,lambda x:x['backend_reply']['diagnostic_output'].update(consumed_imu_ns='102'))
        with self.assertRaises(ValueError): self.audit()
    def test_independent_gray_reject(self):
        self.fixture['frames'][0]['submit']['grayBase64']=base64.b64encode(b'x'*4096).decode()
        with self.assertRaises(ValueError): self.audit()
    def test_pending_retirement_reject(self):
        self.native(27,lambda x:x['continuity_retirement'].update(pending_camera_discarded=True))
        with self.assertRaises(ValueError): self.audit()
    def test_changed_original_pump_witness_reject(self):
        def change(x):
            wrapper=x['frontend_witness']; body=parse(wrapper['body_utf8']); body['affines_utf8']='[[0,[1,0,0,1,4,5]]]'; body['affines_sha256']=sha(body['affines_utf8'].encode()); wrapper['body_utf8']=encode(body); wrapper['sha256']=sha(wrapper['body_utf8'].encode())
        self.native(5,change)
        with self.assertRaises(ValueError): self.audit()
    def test_foreign_source_clock_reject(self):
        self.fixture['frames'][0]['pump']['sourceClock']='foreign'
        with self.assertRaises(ValueError): self.audit()
    def test_nonfinite_json_reject(self):
        for body in ('{"x":NaN}','{"x":1e9999}'):
            with self.assertRaises(ValueError): parse(body)
    def test_duplicate_json_reject(self):
        with self.assertRaises(ValueError): parse('{"x":1,"x":2}')
    def test_bool_integer_and_fractional_identity_are_distinct(self):
        self.assertFalse(same(1,True)); self.assertFalse(same(1,1.0))
    def test_failed_load_scope_reject(self):
        self.records[1]['value']['Service_or_Binder_exercised']=True
        with self.assertRaises(ValueError): self.audit()


if __name__=='__main__': unittest.main()
