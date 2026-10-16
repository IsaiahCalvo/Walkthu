#!/usr/bin/env python3
"""MIT. Source/profile/401-image identities only; no decode, IMU vector/GT or estimator read."""
from pathlib import Path
import csv,hashlib,json,time,sys,os
sys.dont_write_bytecode=True
H=Path(__file__).resolve().parent;R=H.parents[2];started=time.monotonic();deadline=started+120
sha=lambda b:hashlib.sha256(b).hexdigest()
def pin(p):
 p=Path(p).absolute();h=hashlib.sha256();n=0
 with p.open('rb')as f:
  for b in iter(lambda:f.read(1048576),b''):
   if time.monotonic()>deadline:raise TimeoutError('source-only-preflight120')
   n+=len(b);h.update(b)
 return {'path':str(p),'realpath':str(p.resolve()),'bytes':n,'sha256':h.hexdigest()}
old=json.loads((H/'../worker/plan.json').read_text());base=json.loads((R/'experiments/original-flow-packaged-replay/grid32/node-kernel/plan.json').read_text());runtime=base['runtime'];data=Path(runtime['cameraIndex']['path']).parents[2];images=[]
with Path(runtime['cameraIndex']['path']).open()as f:
 for i,row in enumerate(csv.reader(line for line in f if line.strip()and not line.startswith('#'))):
  if i>400:break
  if len(row)!=2 or not row[0].isdecimal()or len(row[0])>19 or int(row[0])>2**63-1 or Path(row[1]).name!=row[1]:raise ValueError('source-index')
  images.append({'sourceIndex':i,**pin(data/'mav0/cam0/data'/row[1])})
if len(images)!=401:raise ValueError('all401-predeclared-source-pins')
# camera CSV lives mav0/cam0; dataRoot is dataset root, not fabricated Android metadata.
sourceCal=Path(runtime['calibration']['path']);sourceCfg=Path(runtime['config']['path']);cal=json.loads(sourceCal.read_text());cfg=json.loads(sourceCfg.read_text());v=cal['value0'];assert v['resolution'][0]==[512,512]and v['intrinsics'][0]['camera_type']=='ds'
v['intrinsics']=v['intrinsics'][:1];v['T_imu_cam']=v['T_imu_cam'][:1];v['resolution']=[[480,480]]
for k in ['fx','fy']:v['intrinsics'][0]['intrinsics'][k]*=480/512
for k in ['cx','cy']:v['intrinsics'][0]['intrinsics'][k]=(v['intrinsics'][0]['intrinsics'][k]+.5)*480/512-.5
assert len(v['calib_accel_bias'])==9 and len(v['calib_gyro_bias'])==12
v['calib_accel_bias']=[0]*9;v['calib_gyro_bias']=[0]*12
assert cfg['value0']['config.vio_max_iterations']==7 and cfg['value0']['config.optical_flow_max_iterations']==5
from config_variant import derive_config15
variant=derive_config15(sourceCfg.read_bytes())
files={'calibration.json':json.dumps(cal,separators=(',',':'),allow_nan=False),'config.json':variant.decode()};fileHashes={k:sha(v.encode())for k,v in files.items()}
baseline=json.loads((H/'../public-worker/plan.json').read_text())
assert fileHashes['calibration.json']==baseline['derivedFilesSha256']['calibration.json']
assert pin(sourceCfg)==baseline['originalConfig']
processingSources=[pin(H/n)for n in ['producer.py','profile.mjs','pipeline.mjs','backend.mjs']]+[pin(H/'../worker/variant/experiments/basalt-frontend-pipeline/wasi/client.mjs')]
profiles={};processing={}
for rate,step in [('source20Hz',1),('authored10Hz',2)]:
 p={'protocol':'provided-public-high-detail-processing/v1','id':'tumvi-provided-gray8-floor-nearest480-'+rate+'/v1','selectionStep':step,'sourceInput':'original source ns and corrected author IMU with no host rewrite','sampling':'floor-center nearest16bit then //256,512square→480square','sourceCalib':pin(sourceCal),'derivedFileHashes':fileHashes,'frontend':old['artifacts']['frontend.wasm'],'sources':processingSources};body=(json.dumps(p,sort_keys=True,separators=(',',':'))+'\n').encode();processing[rate]={'id':p['id'],'sha256':sha(body),'definition':p}
 profiles[rate]={'files':files,'filesSha256':fileHashes,'processing':{'id':p['id'],'sha256':sha(body)}}
# Provided calibration remains in external generated input, not Git/app assets.
external=Path('/tmp/walkthu-native-high-detail-profile-external')/('budget15-source-'+sha(json.dumps(processing,sort_keys=True).encode())[:16]);external.mkdir(parents=True,exist_ok=True)
body=('// MIT. Generated exact provided-public files, never Android authority.\nexport const sealed='+json.dumps(profiles,separators=(',',':'),allow_nan=False)+';\n').encode();generated=external/'sealed-profiles.mjs'
if generated.exists()and generated.read_bytes()!=body:raise ValueError('immutable-generated-source-path')
generated.write_bytes(body)
(H/'processing-identities.json').write_text(json.dumps(processing,indent=2)+'\n')
sourceInputs=[pin(p)for p in sorted(H.rglob('*'))if p.is_file()and p.name not in ['plan.json','runtime-plan.json']and'results'not in p.parts and'__pycache__'not in p.parts]
sourceInputs += old['inputs'] # exact frozen authored-variant sources; no source widening at runtime.
producerInputs={'profileParser':pin(R/'experiments/jsfeat-device-profiles/producer.py'),'imuParser':pin(R/'experiments/native-worker-vio/public-observer-check/producer.py')}
sourceInputs +=list(producerInputs.values());sourceInputs +=[pin(R/'experiments/original-flow-packaged-replay/stage.py'),pin(R/'experiments/original-flow-packaged-replay/resources.py')]
tools={k:pin(runtime[k]['path'])for k in ['node','python','opencv','numpy']};tools['esbuildMain']=pin('/workspace/scratch/indoor-runtime/node_modules/esbuild/lib/main.js');tools['esbuildBinary']=pin('/workspace/scratch/indoor-runtime/node_modules/@esbuild/linux-x64/bin/esbuild')
cases=[{'name':rate+'-'+kind,'rate':rate,'step':step,'kind':kind,'expectedFrames':count,'caseWholeMs':180000 if kind=='nominal'else 120000 if kind=='prefix'else 30000}for rate,step in [('source20Hz',1),('authored10Hz',2)]for kind,count in [('nominal',201),('prefix',101),('empty',1),('frozen',2)]]
plan={'protocol':'high-detail-provided-public-source-plan/v1','status':'controlled-config15-source-prepared-runtime-UNRUN','executionTree':str(R),'dataRoot':str(data),'cases':cases,'expectedTransactions':610,'fixSchedules':[[0,50],[33,100],[33,150],[33,200]],'GTRead':False,'nativeQualified':False,'numericalParity':'failed','uiResponsiveness':'Node only: NOT ASSESSED, browser250 gate not passed or relaxed','sourceInputs':sourceInputs+[pin(H/'../public-worker/plan.json'),pin(H/'../public-worker/results/public-first/publication.json'),pin(H/'../public-worker/results/public-first/external-inventory.json')],'sourceImages':images,'sourceCsvs':{k:pin(runtime[k]['path'])for k in ['cameraIndex','imuIndex']},'originalCalibration':pin(sourceCal),'originalConfig':pin(sourceCfg),'configurationAuthority':'CONTROLLED ABLATION: exact native3b bytes with ONLY vio_max_iterations token7→15, up to16 attempts; optical-flow5/all other bytes unchanged; NOT actual current app config', 'derivedFilesSha256':fileHashes,'derivedProfiles':pin(generated),'processing':processing,'tools':tools,'producerInputs':producerInputs,'artifacts':{k:v for k,v in old['artifacts'].items()if k!='config.json'},'licenses':old['licenses'],'resource':{'runtimePhysicalEngineeringEstimateBytes':2147483648,'materializationPhysicalEngineeringEstimateBytes':402653184,'mainNodeHeapMiB':256,'workerOldHeapMiB':256,'workerYoungHeapMiB':64,'wasmMaximaMiB':[512,512],'pythonAndProcessAllowanceMiB':512,'estimateMeaning':'2GiB engineering forecast, not hard aggregate quota/reservation; WASM outside JS heaps; sampled unsampled spikes possible','sharedAnonShmemKernelLimitBytes':16106127360,'watchSeconds':.5,'OOMChangePermitted':False,'tmpReserveBytes':536870912,'overlayReserveBytes':134217728,'maxOutputBytes':134217728,'maxFileBytes':33554432},'bounds':{'controlsWholeSeconds':60,'controlsChildSeconds':30,'expectedControls':17,'materializeWholeSeconds':60,'materializeChildSeconds':40,'runtimeWholeSeconds':600,'runtimeChildSeconds':570,'rpcMs':900,'initMs':5000,'frameMs':1000,'watchdogMs':1001,'journalMs':5000,'prefixPairsPerRate':101,'maximumWireBytes':524288,'rawImuRecords':64,'pairedImuRows':32,'features':512},'limitations':['Authored10Hz selector0,2 retains original indices/ns; not measured native delivery/acquisition clock mapping','201inputs20Hz≈10s vs10Hz≈20s; no equal-duration claim','Native floor-nearest integer source pixel differs INTER_AREA; ideal affine K residual≤.5 source pixels/axis, unmeasured','Provided author corrected IMU export: preserve raw values; backend affine zero avoids second correction; no online calibration/GT fit','raw64 remains distinct old variant, may fail gaps/backlog; never truncate/drop or borrow Mono128proof','same30/30/.05+8exact mature LMDB-host IDs/3rolling transitions and solver/clock gates; no geometric match truth/hardware qualification','Prefix excludes only control label, backend steady timestamps and per-world random owner tokens; actual loader validates all contexts; remaining solver/registration fields compared','All four synthetic user fix schedules preserved in input ordinals; unavailable taps remain unqualified. No surveyed coordinates/GT; synthetic registration availability only'],'requiresRootReviewBeforeRuntime':True,'requiresSealedCurrentBundleBeforeRuntime':True}
inventory=json.loads((H/'../public-worker/results/public-first/external-inventory.json').read_text())
plan['baselineComparison']={'sourcePlan':pin(H/'../public-worker/plan.json'),'publication':pin(H/'../public-worker/results/public-first/publication.json'),'externalFiles':inventory['files'],'allSourceInputsCompared':True,'requiredLogicalInputPairs':610,'sourceClockAndImuHashMustMatch':True,'sourceIndices':'all fixed cases in chronological input ordinal order; no outcome selection','expectedBaselineMaps':0,'baselineResultNotReusedAsVariantPass':True}
plan['configDelta']={'field':'value0.config.vio_max_iterations','before':7,'after':15,'sourceConfig':pin(sourceCfg),'variantConfigSha256':fileHashes['config.json'],'allOtherConfigBytesExact':True,'reverseProof':'derive_config15 replaces exactly one frozen ASCII numeric token and checks reverse reconstruction'}
b=(json.dumps(plan,indent=2)+'\n').encode();(H/'plan.json').write_bytes(b);print(json.dumps({'planSha256':sha(b),'inputImages':len(images),'sourceInputs':len(sourceInputs),'derivedProfiles':pin(generated),'preparationSeconds':time.monotonic()-started}))
