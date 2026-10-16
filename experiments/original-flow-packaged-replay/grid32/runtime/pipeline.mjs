// MIT. Actual separate original-Flow frontend + lifecycle backend in one persistent Worker.
// Public provided-source profile only; no Android facts or native calibration are fabricated.
import {retireOriginalFlowOwners}from'../../../original-flow-native-runtime/retirement.mjs';
const AUTHORITY='provided-TUMVI-room1-calibration-no-phone-authority';
const SOURCE=Object.freeze({source_clock:'TUMVI-author-common-nanoseconds',clock_epoch:'room1-author-export-1',frame_epoch:'original-flow-worker-first-origin-v1'});
const ns=v=>{if(typeof v!=='string'||!/^(0|[1-9][0-9]{0,18})$/.test(v)||BigInt(v)>9223372036854775807n)throw Error('exact-public-source-ns');return BigInt(v);};
const triple=v=>Array.isArray(v)&&v.length===3&&v.every(x=>typeof x==='number'&&Number.isFinite(x));
async function hash(bytes){return[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(v=>v.toString(16).padStart(2,'0')).join('');}
export async function createPublicFlowPipeline(payload,ports,artifacts,trace=()=>{}){
 if(payload.authority!==AUTHORITY||artifacts.lifecycleContract!=='strict-leaf-eligible-sticky-v1'||artifacts.lineagePolicy!=='rolling-four-mature-sets-v1'||artifacts.backend.sha256!=='659bc07edfef93fc786cd1c6314c1374b0053ae24c8fc8f88aaf70b23b63e701')throw Error('explicit-sealed-public-flow-authority');
 for(const key of ['frontend','backend']){const bytes=payload[key+'Module'];if(!(bytes instanceof Uint8Array)||bytes.byteLength!==artifacts[key].bytes||await hash(bytes)!==artifacts[key].sha256)throw Error('exact-sealed-worker-artifact');}
 if(!payload.files||Object.keys(payload.files).sort().join()!=='calibration.json,config.json')throw Error('exact-provided-profile-files');
 for(const key of ['calibration.json','config.json']){const value=payload.files[key];if(typeof value!=='string'||new TextEncoder().encode(value).length>131072||await hash(new TextEncoder().encode(value))!==artifacts.filesSha256[key])throw Error('exact-provided-profile-file');}
 if(JSON.parse(payload.files['config.json']).value0['config.vio_max_iterations']!==7)throw Error('exact-original-eight-attempt-profile');
 if(!payload.frontendFiles||Object.keys(payload.frontendFiles).sort().join()!=='calibration.json,config.json')throw Error('exact-grid32-frontend-files');
 for(const key of ['calibration.json','config.json']){const value=payload.frontendFiles[key];if(typeof value!=='string'||new TextEncoder().encode(value).length>131072||await hash(new TextEncoder().encode(value))!==artifacts.frontendFilesSha256[key])throw Error('exact-grid32-frontend-file');}
 if(payload.frontendFiles['calibration.json']!==payload.files['calibration.json']||JSON.parse(payload.frontendFiles['config.json']).value0['config.optical_flow_detection_grid_size']!==32||JSON.parse(payload.files['config.json']).value0['config.optical_flow_detection_grid_size']!==40)throw Error('separate-frontend32-backend40');
 let front=null,back=null,handle=null,gate=null,busy=false,closed=false,sourceRejected=false,sequence=0,previousCamera=-1n,previousImu=-1n,previousImuOrdinal=-1,previousPixels=null,previousEmission=-1n;
 const call=command=>back.call({...command,...SOURCE,...(handle===null?{}:{handle})});
 try{
  trace('frontend-init-begin');front=await ports.frontendHost.create({module:payload.frontendModule,files:payload.frontendFiles},s=>trace('frontend-'+s));const ready=front.call({action:'create'});if(ready.status!=='ready'||ready.resolution?.join()!=='240,240'||ready.detection_grid_size!==32||ready.frontend_profile!=='provided-public-flow-grid32-sensitivity/v1')throw Error('actual-frontend-ready');trace('frontend-init-end');
  trace('backend-init-begin');back=await ports.backendHost.create({module:payload.backendModule,files:payload.files},s=>trace('backend-'+s));const created=call({action:'create',mode:'mono',qualification:'unqualified-source'});if(created.status!=='created'||!Number.isSafeInteger(created.handle)||created.handle<1)throw Error('actual-backend-owner');handle=created.handle;trace('backend-init-end');
  gate=ports.providerFactory({sourceClock:SOURCE.source_clock,clockEpoch:SOURCE.clock_epoch,frameEpoch:SOURCE.frame_epoch,worldEpoch:'public-original-flow-worker-world-v1',reactorHandle:handle,artifactSha256:artifacts.backend.sha256},{profileId:'provided-room1-DS240square-native-floor-nearest',profileRestartKey:'provided-calib:'+artifacts.filesSha256['calibration.json']+':config:'+artifacts.filesSha256['config.json']+':frontendGrid32:'+artifacts.frontendFilesSha256['config.json'],allowUnmeasuredExperimentalModel:true,allowConfiguredGravityZUpAssumption:true,lineagePolicy:artifacts.lineagePolicy});
 }catch(error){try{front?.dispose();}catch{}try{back?.dispose();}catch{}closed=true;throw error;}
 async function process(header,pixels){
  if(closed||busy)throw Error('flow-worker-one-flight-or-retired');busy=true;
  try{
   if(!header||header.source_camera_index!==sequence||header.width!==240||header.height!==240||header.bytes!==57600||!(pixels instanceof Uint8Array)||pixels.byteLength!==57600||!Array.isArray(header.imu)||!header.imu.length||header.imu.length>32)throw Error('exact-bounded-public-frame');
   const target=ns(header.source_ns),available=ns(header.available_source_ns);if(target<=previousCamera||available<=target)throw Error('causal-public-frame-clock');
   trace('frame-hash-begin',{index:sequence});if(await hash(pixels)!==header.transformed_pixels_sha256)throw Error('actual-source-pixel-identity');trace('frame-hash-end',{index:sequence});
   const empty=pixels.every(v=>v===0),repeat=previousPixels!==null&&pixels.every((v,i)=>v===previousPixels[i]);previousPixels=pixels.slice();
   trace('frontend-flow-begin',{index:sequence});const flow=front.call({action:'frame',source_ns:header.source_ns,ordinal:sequence,width:240,height:240,bytes:57600,capture_id:'room1-cam0-'+sequence,...SOURCE},pixels);trace('frontend-flow-end',{index:sequence});
   if(flow.status!=='processed')throw Error('actual-frontend-frame');const features=flow.features;
   if(await hash(new TextEncoder().encode(JSON.stringify(header.imu)))!==header.source_imu_records_sha256)throw Error('actual-source-IMU-identity');trace('imu-batch-begin',{index:sequence});
   for(const sample of header.imu){const stamp=ns(sample.source_ns);if(stamp<=previousImu||sample.source_csv_ordinal!==previousImuOrdinal+1||!triple(sample.accel)||!triple(sample.gyro)||sample.accel_unit!=='m/s2'||sample.gyro_unit!=='rad/s'||sample.source_vector_frame!=='TUMVI-author-corrected-IMU-coordinate-frame')throw Error('exact-original-IMU-scope-order-units');if(call({action:'imu',source_ns:sample.source_ns,accel:sample.accel,gyro:sample.gyro}).status!=='accepted-imu')throw Error('actual-IMU-admission');previousImu=stamp;previousImuOrdinal=sample.source_csv_ordinal;}
   if(previousImu!==available)throw Error('actual-ingested-first-later-watermark');trace('imu-batch-end',{index:sequence});
   const sourceValid=!empty&&!repeat;trace('backend-camera-begin',{index:sequence});const camera=call({action:'camera',source_ns:header.source_ns,capture_id:'room1-cam0-'+sequence,observations:[features],source_valid:sourceValid});let output=null,result;
   if(!sourceValid){if(camera.status!=='invalid'||camera.reason!=='source-failure-reset-required')throw Error('unchanged-negative-source-gate');sourceRejected=true;closed=true;result=gate.lose('source-failure-reset-required');}
   else{
    if(camera.status!=='accepted-camera')throw Error('actual-camera-admission');const pumped=call({action:'pump'});output=pumped.diagnostic_output;const consumed=ns(pumped.consumed_imu_ns);
    if(pumped.status!=='emitted'||pumped.metric_pose!==null||pumped.native_qualified_position!==false||!output||output.finite!==true||output.revision!==0||output.target_ns!==header.source_ns||output.consumed_imu_ns!==pumped.consumed_imu_ns||output.synthetic_support_eligible!==false||output.native_qualified_position!==false||ns(output.maximum_consumed_imu_gap_ns)>20000000n||consumed<target||consumed>target+10000000n||consumed>available||ns(output.receipt_steady_ns)<ns(output.emission_steady_ns)||ns(output.emission_steady_ns)<previousEmission||Object.keys(SOURCE).some(k=>output[k]!==SOURCE[k]))throw Error('actual-public-emission-clock-integrity');
    previousEmission=ns(output.emission_steady_ns);result=gate.accept({diagnosticOutput:output,expectedCaptureId:'room1-cam0-'+sequence,expectedTargetNs:header.source_ns});
   }
   trace('backend-camera-end',{index:sequence});previousCamera=target;const index=sequence++;
   return{status:'processed',index,diagnostic:{frontend:'original-Basalt-WASI-Flow',observations:features.length,emitted:output!==null,sourceRejected:!sourceValid,providerState:result.state,providerReason:result.reason,nativeQualified:false,sourceToHostMapping:null},externalOnly:{input:header,affines:flow.affines,features,output,provider:result}};
  }catch(error){closed=true;gate.lose('source-or-runtime-failure');throw error;}finally{busy=false;}
 }
 let retirement=null;
 function dispose(){if(retirement)return retirement;if(busy)throw Error('flow-worker-dispose-busy');closed=true;gate?.lose('worker-retired');retirement=(async()=>{try{return await retireOriginalFlowOwners({frontend:front,backend:back,expectedSourceRejection:sourceRejected,finish:()=>call({action:'finish'})});}finally{previousPixels=null;}})();return retirement;}
 return Object.freeze({process,dispose});
}
