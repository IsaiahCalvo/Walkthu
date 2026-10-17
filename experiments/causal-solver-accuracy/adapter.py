"""Original MIT. Exact sealed provided-public row adapter; no source/GT fitting."""
import json,math
from evaluator import rigid,solver
FAULTS=solver.FAULTS

def decode(rows,rule,queries=201):
 samples=[];prior=-1;owner=None;registration=None
 for index,row in enumerate(rows):
  if index>=queries or set(row)!=set(['input','affines','features','output','provider']):raise ValueError('bounded-exact-sealed-row-shape')
  i=row['input'];d=row['output'];p=row['provider'];target=rigid.ns(i['source_ns'])
  if type(i['source_camera_index'])is not int or type(i['input_ordinal'])is not int or i['input_ordinal']!=index or i['source_camera_index']!=index*rule['step']or i['rate']!=rule['rate']or i['width']!=480 or i['height']!=480:raise ValueError('frozen-rate-source-index')
  if target<=prior or prior>=0 and target-prior>250000000:raise ValueError('source-order-or250ms-gap')
  prior=target
  if not isinstance(d,dict)or d['target_ns']!=i['source_ns']or d['capture_id']!='room1-cam0-'+str(i['source_camera_index']):raise ValueError('current-source-target-and-capture')
  if d['source_clock']!='TUMVI-author-common-nanoseconds'or d['clock_epoch']!='room1-author-export-1'or d['frame_epoch']!=rule['frame_epoch']or d['frame']!='Basalt-local-world-from-IMU-body-T_world_imu'or d['units']!='m':raise ValueError('known-provided-IMU-frame-and-source-clock')
  consumed=rigid.ns(d['consumed_imu_ns']);emitted=rigid.ns(d['emission_steady_ns']);received=rigid.ns(d['receipt_steady_ns'])
  if not target<=consumed<=target+10000000 or consumed>rigid.ns(i['available_source_ns'])or received<emitted or type(d['revision'])is not int or d['revision']!=0 or rigid.ns(d['maximum_consumed_imu_gap_ns'])>20000000:raise ValueError('actual-consumed-current-clock-integrity')
  if d['native_qualified_position']is not False or p['nativeQualified']is not False or p['physicalAccuracy']is not None or p['state']not in ['waiting','conditional','lost']:raise ValueError('no-physical-candidate-promotion')
  if (p['candidate']is not None)!=(p['state']=='conditional'):raise ValueError('provider-state-candidate-consistency')
  ctx=d['generic_context'];cert=d.get('solver_continuity');obs=d.get('source_support_observer');initialized=None
  if ctx['module_sha256']!=rule['module_sha256']or ctx['host_sha256']!=rule['host_sha256']or ctx['calibration_sha256']!=rule['calibration_sha256']or ctx['config_sha256']!=rule['config_sha256']or ctx['image_processing_identity']!=rule['processing_id']or ctx['processing_implementation_sha256']!=rule['processing_sha256']:raise ValueError('exact-built-model-processing-context')
  if any(ctx[k]!=d[k]for k in ['source_clock','clock_epoch','frame_epoch'])or ctx['native_qualified']is not False or ctx['physical_accuracy']is not None:raise ValueError('exact-model-source-context')
  if owner is not None and ctx!=owner:raise ValueError('mixed-model-instance-or-source-world')
  owner=ctx
  if isinstance(cert,dict)and cert.get('complete')is True:
   r=cert['registration']
   if registration is not None and r!=registration:raise ValueError('changed-actual-registration')
   registration=r
   if any(type(r.get(k))is not int for k in ['frame_sequence_at_registration','world_establishment_count','initialization_count','handle'])or type(cert.get('handle'))is not int or not 0<r['handle']<=2147483647 or r.get('complete')is not True or r.get('frame_sequence_at_registration')!=0 or r.get('world_establishment_count')!=0 or r.get('initialization_count')!=1 or r.get('handle')!=cert.get('handle')or r.get('context')!={k:ctx[k]for k in ['calibration_sha256','config_sha256','image_processing_identity']}:raise ValueError('source-certified-current-registration')
   if any(cert.get(k)!=d[k]or r.get(k)!=d[k]for k in ['source_clock','clock_epoch','frame_epoch'])or cert.get('target_ns')!=i['source_ns']or cert.get('frame_sequence')!=str(index+1):raise ValueError('actual-initialization-certificate-target')
   ic,wc=cert.get('initialization_count'),cert.get('world_establishment_count')
   if type(ic)is not int or type(wc)is not int or ic!=1 or wc not in(0,1):raise ValueError('actual-initialized-world-counts')
   initialized=wc==1
  good_observer=isinstance(obs,dict)and obs.get('metadata_complete')is True and obs.get('available')is True and obs.get('invalid_event')is False and all(type(obs.get(k))is int and obs[k]==0 for k in FAULTS)
  position=quaternion=None;pose_reason='unknown-initialized-current-pose'
  if d.get('finite')is True and initialized is True and good_observer:
   try:position=rigid.vector(d['position'],3);quaternion=rigid.quaternion(d['quaternion_wxyz']);pose_reason='finite-initialized-source-pose-not-candidate-admission'
   except ValueError:position=quaternion=None;pose_reason='invalid-finite-pose-or-unit-quaternion'
  if p['candidate']is not None:
   c=p['candidate']
   if [c[k]for k in ['xM','yM','upM']]!=d['position']or c['quaternionWxyz']!=d['quaternion_wxyz']or c['targetNs']!=i['source_ns']or c['consumedImuNs']!=d['consumed_imu_ns']or c['artifactSha256']!=rule['module_sha256']:raise ValueError('unchanged-current-candidate-output')
  classification=solver.classify(d,7)
  samples.append({'index':index,'source_camera_index':i['source_camera_index'],'t_ns':target,'position':position,'quaternion':quaternion,'initialized':initialized,'admittedPose':position is not None,'poseReason':pose_reason,'solverClass':classification['category'],'providerState':p['state'],'providerReason':p['reason'],'rawConverged':classification['rawConverged'],'rawTerminated':classification['rawTerminated'],'acceptedAttempts':classification['acceptedAttempts'],'sourceReceiptNs':received,'sourceEmissionNs':emitted,'sourceConsumedNs':consumed})
 if len(samples)!=queries:raise ValueError('entire-fixed-query-denominator')
 return samples

def load_rows(path,rule):
 def rows():
  with open(path)as f:
   for line in f:
    if len(line.encode())>1048576:raise ValueError('one-MiB-row-cap')
    yield json.loads(line,parse_constant=lambda _:(_ for _ in()).throw(ValueError('nonfinite-JSON')))
 return decode(rows(),rule)
