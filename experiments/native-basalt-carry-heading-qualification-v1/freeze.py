# SPDX-License-Identifier: MIT
"""Small source/metadata only. No raw/source pose/reference body reads or runtime."""
import hashlib,json
from pathlib import Path
H=Path(__file__).resolve().parent;ROOT=Path('/workspace/scratch/indoor-runtime');M=1024**2
OUT=Path('/workspace/scratch/native-basalt-carry-heading-external')
def pin(p):
 p=Path(p);b=p.read_bytes();return{'path':str(p.absolute()),'realpath':str(p.resolve()),'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
def main():
 if(H/'plan.json').exists():raise ValueError('fresh-immutable-heading-plan-required')
 old_path=ROOT/'experiments/native-basalt-gnu-position-fix-v1/plan.json';old=json.loads(old_path.read_bytes());pins=dict(old['pins'])
 def add(p):
  v=pin(p);pins[v['path']]={k:v[k]for k in ['realpath','bytes','sha256']};return v
 for p in H.iterdir():
  if p.is_file()and p.name!='plan.json':add(p)
 for p in [ROOT/'experiments/native-basalt-gnu-position-fix-v1/position-fix.ts',old_path,
   ROOT/'experiments/native-basalt-jni/frontend-witness-v2/prepared-v2-final/backend.cpp',
   Path('/workspace/scratch/basalt-runtime-external/headers/include/basalt/calibration/calibration.hpp'),
   Path('/workspace/scratch/basalt-runtime-external/headers/include/basalt/serialization/headers_serialization.h'),
   Path('/workspace/scratch/basalt-runtime-external/headers/include/basalt/camera/double_sphere_camera.hpp')]:add(p)
 node_prefix=old['node_prefix'];tsc=ROOT/'node_modules/typescript/lib/tsc.js';esbuild=ROOT/'node_modules/esbuild/bin/esbuild'
 stages={}
 for stage in ['controls','actual']:
  out=OUT/(stage+'-v1');target=H/('heading.test.ts'if stage=='controls'else'experiment.ts');name='tests.cjs'if stage=='controls'else'experiment.cjs'
  commands=[{'name':'strict-types','argv':[*node_prefix,str(tsc),'--noEmit','--strict','--skipLibCheck','--target','ES2022','--module','commonjs','--moduleResolution','node','--esModuleInterop','--types','node','--typeRoots',str(ROOT/'node_modules/@types'),'--lib','ES2022,DOM',*[str(H/n)for n in ['heading.ts','experiment.ts','heading.test.ts']]],'cap_s':45},
   {'name':'bundle','argv':[str(esbuild),str(target),'--bundle','--platform=node','--target=node22','--format=cjs','--outfile='+str(out/name),'--metafile='+str(out/'bundle.meta.json')],'cap_s':15}]
  if stage=='controls':commands.append({'name':'node-controls','argv':[*node_prefix,'--test','--test-concurrency=1',str(out/name)],'cap_s':45})
  stages[stage]={'output':str(out),'commands':commands,'budgets_s':[70,10,6,4]if stage=='controls'else[150,12,12,6],'forecast_bytes':(512 if stage=='controls'else 1024)*M}
 policy={'schema':'walkthu-carry-heading-frozen-plan/v1','status':'source-only-unexecuted','queries':601,'sourceFixOrdinals':[33,173],'chordM':.5,'horizontalNormMinimum':.1,'maximumSourceGapNs':'1000000000','quaternionNormTolerance':.001,'mapVsScaledSourceDistanceRelativeTolerance':1e-9,'sameCausalTwoFixScale':True,'unit':'metres','orientation':'R_world_imu * R_imu_camera * +Z_camera','sourceFrame':'Basalt-local-world-from-IMU-body-T_world_imu','source_model':old['raw_inputs']['calibration'],'physicalUp':None,'phoneOrHumanHeadingQualified':False,'GTOrientationUsed':False,'prefixes':[1,8,32,128,300],'max_output_bytes':32*M,'max_file_bytes':16*M,'prospective_output_admission_bytes':192*M,'tmp_reserve_bytes':512*M,'source_reserve_bytes':128*M,'newEstimatorQueries':0,'rootLeaseRequired':True,'expected_authored_controls':18,'prior_f70_plan':pin(old_path)}
 policy.update(cwd=old['cwd'],pins=pins,entry_sha256=pin(H/'run.py')['sha256'],stages=stages,node_prefix=node_prefix,root_input_helper=old['root_input_helper'],raw_inputs=old['raw_inputs'],reference=old['reference'],prior_metric_receipt=old['prior_metric_receipt'],prior_metric_tool=old['prior_metric_tool'])
 (H/'plan.json').write_text(json.dumps(policy,indent=2)+'\n');print(json.dumps({'plan_sha256':pin(H/'plan.json')['sha256'],'source_pins':len(pins),'actual_data_or_GT_read':False}))
if __name__=='__main__':main()
