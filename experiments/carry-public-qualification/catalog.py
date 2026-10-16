"""Original MIT. Source admission only; no sensor/label rows or fitted transforms."""
import json
from pathlib import Path
import zipfile

IPIN_SHA256 = '120049c79f0e75bb8de5cb01ce50e299b7b0c29e5b75bad7d88655bd167f2d77'
IPIN_BYTES = 148299059
CATALOG = {
 'ipin2025-track3': {'rights':'CC-BY-4.0','archive_sha256':IPIN_SHA256,'archive_bytes':IPIN_BYTES,
  'sensor_input':'ACCE gravity-including SI; AHRS logged Euler; native SensorEvent and app uptime clocks remain separate',
  'source_frame':'conditional logger device-to-magnetic-ENU Rz*Rx*Ry; exact APK/physical frame unverified',
  'physical_frame_verified':False,'continuous_rig_pose_reference':False,'signed_pedestrian_heading_reference':False,'independent_walking_activity_reference':False,
  'conditional_axis_diagnostic':'existing documented-hypothesis adapter only; do not promote source profile',
  'independent_truth':'Sparse position landmarks; organizer explicitly allows stops/U-turns/free motion between landmarks'},
 'tumvi-room1': {'rights':'CC-BY-4.0','archive_sha256':'20354392eab5cc82c9770ed29cf0130c5acce0db54a257571499008fb34c398f',
  'sensor_input':'Provided calibrated camera/IMU rig; MoCap T_world_imu and consistent source timestamps under author export',
  'source_frame':'provided rig IMU frame, not pedestrian body or a PDF',
  'physical_frame_verified':False,'continuous_rig_pose_reference':True,'signed_pedestrian_heading_reference':False,'independent_walking_activity_reference':False,
  'conditional_translation_diagnostic':'reuse existing sealed public translation scorer, no new direction fit',
  'independent_truth':'Rig translation/orientation can score device motion after candidate seal; neither is human facing/walking heading'},
}

def admit(dataset, purpose='walking-heading'):
 if dataset not in CATALOG:
  return {'state':'refused','reasons':['unreviewed-dataset'],'walking_heading':None}
 c=CATALOG[dataset]
 if c.get('rights')!='CC-BY-4.0':return {'state':'refused','reasons':['reviewed-reuse-rights-missing'],'walking_heading':None}
 if purpose=='walking-heading':
  required=['physical_frame_verified','signed_pedestrian_heading_reference','independent_walking_activity_reference']
  missing=[k for k in required if c.get(k) is not True]
  return {'state':'refused'if missing else'admitted','reasons':missing,'walking_heading':None}
 if purpose=='conditional-axis' and dataset=='ipin2025-track3':
  return {'state':'conditional-diagnostic-only','reasons':['reuse-existing-documented-logger-hypothesis','antipodal-sign-unresolved','walking-activity-unknown'],'walking_heading':None}
 if purpose=='conditional-device-translation' and c['continuous_rig_pose_reference']:
  return {'state':'conditional-diagnostic-only','reasons':['provided-rig-model-only','reference-opens-only-after-candidate-seal','not-pedestrian-heading'],'walking_heading':None}
 return {'state':'refused','reasons':['unsupported-purpose-or-reference'],'walking_heading':None}

def extract_walking_input(dataset, open_sensor_rows):
 """An actual extraction gate: refuses before opening any observations or labels."""
 decision=admit(dataset)
 if decision['state']!='admitted':return {**decision,'sensor_rows_opened':False,'label_rows_opened':False,'packets':None}
 raise RuntimeError('No reviewed adapter has signed pedestrian truth; cannot synthesize one')

def inspect_ipin_directory(path):
 """Bounded ZIP directory metadata, never ZipFile.open/read or sensor/GT parsing."""
 p=Path(path)
 if p.stat().st_size!=IPIN_BYTES:raise ValueError('cached-archive-size-mismatch')
 with zipfile.ZipFile(p) as z:
  info=z.infolist()
  if len(info)>2048:raise ValueError('directory-member-cap')
  selected=[]
  for f in info:
   n=f.filename
   if len(n)>1024:raise ValueError('directory-name-cap')
   if n.endswith(('IPIN2025_T3_ScoringTrial03.txt','IPIN2025_T3_ScoringTrial04sorted.txt','GT_IPIN2025_T3_ScoringTrial03.csv','GT_IPIN2025_T3_ScoringTrial04.csv')):
    selected.append({'name':n,'bytes':f.file_size,'compressed_bytes':f.compress_size,'crc32':f'{f.CRC:08x}'})
 return {'archive_bytes':p.stat().st_size,'previously_verified_sha256':IPIN_SHA256,'sha256_recomputed_this_run':False,'directory_members':len(info),'selected':selected,'sensor_rows_opened':False,'label_rows_opened':False,'decision':extract_walking_input('ipin2025-track3',lambda:None)}

if __name__=='__main__':
 import argparse
 parser=argparse.ArgumentParser();parser.add_argument('--ipin',required=True);parser.add_argument('--output',required=True);args=parser.parse_args()
 result={'protocol':'walkthu-carry-public-admission/v1','ipin':inspect_ipin_directory(args.ipin),'dataset_decisions':{k:admit(k)for k in CATALOG}}
 Path(args.output).write_text(json.dumps(result,indent=2)+'\n')
