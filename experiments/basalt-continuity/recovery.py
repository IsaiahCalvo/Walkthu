"""Authored causal evidence-contract checker; not an observer or position provider."""
import re

MAX_IDS=80
MAX_RETIRED=100000

def ids(value):
 if not isinstance(value,list)or len(value)>MAX_IDS or any(type(v)is not int or not 1<=v<=2**31-1 for v in value)or len(set(value))!=len(value):raise ValueError('Invalid internal graph identity set')
 return set(value)
def ns(value):
 if not isinstance(value,str)or not re.fullmatch(r'0|[1-9][0-9]*',value)or int(value)>2**63-1:raise ValueError('Invalid exact source nanoseconds')
 return int(value)

class RecoveryContract:
 def __init__(self,world_epoch,observer_sha256,source_clock,clock_epoch,frame_epoch):
  if not isinstance(world_epoch,str)or not world_epoch or not re.fullmatch('[0-9a-f]{64}',observer_sha256):raise ValueError('Explicit world/observer scope required')
  if any(not isinstance(v,str)or not v or len(v)>256 for v in [source_clock,clock_epoch,frame_epoch]):raise ValueError('Explicit clock/frame provenance required')
  self.provenance={'source_clock':source_clock,'clock_epoch':clock_epoch,'frame_epoch':frame_epoch}
  self.epoch=world_epoch;self.observer=observer_sha256;self.last=None;self.state='initial-unknown';self.anchor=set();self.frozen_anchor=set();self.retired=set();self.streak=0;self.ever=False;self.previous_ids=set()
 def result(self,reason):
  return {'state':self.state,'reason':reason,'contract_supported':self.state=='tracking','recovery_streak':self.streak,'native_qualified_position':False,'metric_pose':None,'evidence_class':'authored-contract-check-only'}
 def terminal(self,reason):self.state='terminal-unknown';self.streak=0;return self.result(reason)
 def accept(self,row):
  if self.state=='terminal-unknown':return self.result('terminal-world-epoch')
  try:
   t=ns(row['target_ns']);consumed=ns(row['consumed_imu_ns'])
   if any(row.get(k)!=v for k,v in self.provenance.items()):return self.terminal('source-clock-or-frame-epoch-change')
   if row['world_epoch']!=self.epoch or type(row['backend_reset_generation'])is not int or row['backend_reset_generation']!=0:return self.terminal('world-reset-or-epoch-change')
   if self.last is not None and(t<=self.last or t-self.last>250000000):return self.terminal('camera-clock-or-gap')
   self.last=t
   if row['finite']is not True or row['source_valid']is not True or row['repeated_pixels']is not False or row['empty_pixels']is not False:return self.terminal('nonfinite-or-invalid-source')
   if type(row['revision'])is not int or row['revision']!=0 or not t<=consumed<=t+10000000:return self.terminal('revision-or-raw-consumption-clock')
   emitted=row['emission_steady_ns'];receipt=row['receipt_steady_ns'];gap=row['maximum_consumed_imu_gap_ns']
   if any(type(v)is not int for v in [emitted,receipt,gap])or not 0<=emitted<=receipt or not 0<=gap<=20000000:return self.terminal('emission-or-IMU-gap-clock')
   current=ids(row['current_ids']);prior_shared=ids(row['shared_ids']);graph=ids(row['current_graph_landmark_ids']);verified=ids(row['verified_graph_inlier_ids']);retiring=ids(row['retired_graph_ids'])
   if not prior_shared<=current or not graph<=current or not verified<=graph:return self.terminal('inconsistent-ID-membership')
   if prior_shared!=current&self.previous_ids:return self.terminal('shared-ID-set-not-actual-prior-intersection')
   self.previous_ids=current.copy()
   self.retired|=retiring
   if len(self.retired)>MAX_RETIRED:return self.terminal('identity-history-cap')
   if verified&self.retired:return self.terminal('retired-graph-ID-reuse')
   area=row['bbox_area_ratio'];feature=(type(area)in [int,float]and .05<=area<=1 and len(current)>=30 and len(prior_shared)>=30)
   health=(row.get('observer_source_sha256')==self.observer and row.get('graph_verification')=='reprojected-current-observations' and len(verified)>=30 and all(row.get(k)is True for k in ['optimizer_numerically_valid','optimizer_converged','optimizer_accepted_step']))
   if not feature or not health:
    if self.state=='tracking':self.frozen_anchor=self.anchor.copy()
    self.state='visual-lost'if self.ever else 'initial-unknown';self.streak=0
    return self.result('insufficient-feature-or-unproven-graph-optimizer-health')
   if not self.ever:
    self.ever=True;self.anchor=verified;self.state='tracking';return self.result('initial-declared-health-contract')
   if self.state=='tracking':
    if len(verified&self.anchor)<30:self.frozen_anchor=self.anchor.copy();self.state='visual-lost';self.streak=0;return self.result('continuous-graph-bridge-lost')
    self.anchor=verified;return self.result('continuous-declared-health-contract')
   bridge=verified&self.frozen_anchor-self.retired
   if len(bridge)<30:self.state='visual-lost';self.streak=0;return self.result('no-proven-preloss-graph-bridge')
   self.streak+=1;self.state='recovery-pending'
   if self.streak>=3:self.state='tracking';self.anchor=verified;self.frozen_anchor=set();self.streak=0;return self.result('three-declared-health-bridge-packets')
   return self.result('await-three-declared-health-bridge-packets')
  except (KeyError,ValueError,TypeError,OverflowError):return self.terminal('malformed-or-missing-required-evidence')
