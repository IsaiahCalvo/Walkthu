# SPDX-License-Identifier: MIT
"""Prepare exact source/tool/assets; no image or WASM execution. Existing cache only."""
import hashlib,json,pathlib,re,sys,os
HERE=pathlib.Path(__file__).resolve().parent
ROOT=pathlib.Path('/workspace/scratch/indoor-runtime')
def sha(p):return hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
def pin(p):
 p=pathlib.Path(p).absolute();return {'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha(p)}
def save(p,v):p.write_text(json.dumps(v,indent=2,sort_keys=True)+'\n')
def closure(entry,paths):
 entry=pathlib.Path(entry).resolve()
 if entry in paths:return
 paths.add(entry)
 if entry.suffix not in ['.mjs','.js']:return
 for ref in re.findall(r"(?:from\s*|import\s*)['\"]([^'\"]+)['\"]",entry.read_text()):
  if ref.startswith('node:'):continue
  if ref.startswith('.')or ref.startswith('/'):closure(entry.parent/ref if ref.startswith('.')else ref,paths)
  else:raise ValueError('unowned-module-import:'+ref)
def prepare(mode):
 base=json.loads((HERE.parent/'ordinal-monocular-partial-replay/plan.json').read_text())
 module=pin('/workspace/scratch/native-worker-assets-external/owned-worker-packet-materialize-v1/assets/apk-assets/walkthu-generic-flow-assets/frontend.wasm')
 if module['sha256']!='fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9'or module['bytes']!=3271389:raise ValueError('exact-existing-module')
 client=ROOT/'experiments/basalt-frontend-pipeline/wasi/client.mjs';host=client.with_name('host.js')
 config=pathlib.Path('/workspace/scratch/basalt-runtime-external/source/data/tumvi_512_config.json')
 if sha(config)!='3b4d22e20da0f19ada6af656ca29a931f010bd7eb2daf36fbe4b4e9a6b8c2b3d':raise ValueError('original-config')
 calibration=json.loads(pathlib.Path(base['calibration']['path']).read_text());v=calibration['value0'];K=base['virtual_K']
 v['resolution']=[[320,240]];v['intrinsics']=[{'camera_type':'pinhole','intrinsics':{'fx':K[0],'fy':K[4],'cx':K[2],'cy':K[5]}}];v['T_imu_cam']=v['T_imu_cam'][:1]
 files={'calibration.json':json.dumps(calibration,separators=(',',':')),'config.json':config.read_text()}
 paths=set()
 for p in HERE.iterdir():
  if p.suffix in ['.mjs','.py','.md']:closure(p,paths)
 for p in [client,host,config,pathlib.Path(module['path']),pathlib.Path(base['node']),pathlib.Path(sys.executable),pathlib.Path(base['calibration']['path']),ROOT/'experiments/basalt-frontend-pipeline/wasi/frontend.cpp',ROOT/'experiments/basalt-frontend-pipeline/wasi/results/diagnostic/source-compiler-audit.json',ROOT/'experiments/basalt-frontend-pipeline/worker/results/prebrowser/assets-manifest.json']:paths.add(p)
 for row in base['pins']:
  if '/continuous-public-replay/experiments/'in row['path']:
   if pin(row['path'])!=row:raise ValueError('canonical-original-source-changed')
   paths.add(pathlib.Path(row['path']))
 for p in [ROOT/'experiments/basalt-frontend-pipeline'/n for n in ['BASALT-LICENSE.txt','OPENCV-LICENSE.txt','FAST-NOTICE.txt','LICENSE']]:paths.add(p)
 declaration={'protocol':'walkthu-basalt-SE2-virtual320-experiment/v1','sourcePixels':base['pixel_transform_id'],'sourceProcessing':base['processing_sha256'],'frontendModule':module['sha256'],'nativeNumericalParity':'failed-original-criteria','newDetections':'hold-until-next-flow','geometry':'unchanged-canonical24','noMetricOrNativeAuthority':True}
 processing=hashlib.sha256(json.dumps(declaration,sort_keys=True,separators=(',',':')).encode()).hexdigest()
 plan={**base,'schema':'walkthu-basalt-SE2-first201/v1','mode':mode,'module':module,'frontend_client_path':str(client),'frontend_host_path':str(host),'frontend_files':files,'processingDeclaration':declaration,'processing_sha256':processing,'baseline_processing_sha256':base['baseline_processing_sha256'],'public_backend_path':base['public_backend_path'],'geometryNumericalChanges':False,'source_clock':'TUMVI-provided-author-nanoseconds','source_clock_qualification':'provided-file-sidecar-not-attested-device-capture','node':base['node'],'driver_path':str(HERE/('controls.mjs'if mode=='controls'else'driver.mjs'))}
 if mode=='replay':
  closure(base['public_backend_path'],paths);paths.add(pathlib.Path(base['producer_path']));paths.add(pathlib.Path(base['python']));paths.add(pathlib.Path(base['calibration']['path']))
  for frame in base['frames']:paths.add(pathlib.Path(frame['path']))
  for row in base['baselines'].values():paths.add(pathlib.Path(row['path']))
  for row in base['pins']:
   if '/rgbd-odometry-venv/lib/'in row['path']:paths.add(pathlib.Path(row['path']))
 plan['original_geometry_source_invariance']='all36-existing-canonical-closure-pins-exact';plan['compiled_header_closure']='inherited-original-source-compiler-audit-not-recompiled-or-rehashed';plan['tool_closure_limit']='Node/Python binaries and numerical packages pinned; OS/stdlib/transitive DSO closure not independently attested'
 plan['pins']=[pin(p)for p in sorted(paths)];plan['limits']={'whole_seconds':45 if mode=='controls' else 180,'work_seconds':35 if mode=='controls' else 160,'own_forecast_bytes':(512 if mode=='controls' else 1024)*1024**2,'other_growth_bytes':3*1024**3,'memory_floor_bytes':1024**3,'tmp_reserve_bytes':512*1024**2,'workspace_reserve_bytes':256*1024**2,'output_cap_bytes':(4 if mode=='controls' else 32)*1024**2}
 dest=HERE/('plan-'+mode+'.json');save(dest,plan);print(json.dumps({'mode':mode,'path':str(dest),'sha256':sha(dest),'pins':len(plan['pins']),'input_source_bytes':sum(p['bytes']for p in plan['pins']),'limits':plan['limits']}))
if __name__=='__main__':prepare(sys.argv[1])
