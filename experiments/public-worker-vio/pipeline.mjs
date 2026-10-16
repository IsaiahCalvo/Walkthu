// MIT adapter; actual canonical frontend and unchanged compiled reactor. Dataset-only authority.
import { VisualFeatureTracker } from '../visual-features/tracker.js';
import { FeatureObservationAdapter } from '../visual-features/feature-observations.js';
import { retireReactor } from './retirement.mjs';
export const SCOPE = Object.freeze({ source_clock: 'TUMVI-author-common-nanoseconds', clock_epoch: 'room1-author-export-1', frame_epoch: 'room1-first-origin-v1' });
export async function create(payload, trace) {
  if (payload.authority !== 'provided-TUMVI-room1-calibration-no-phone-authority' || !payload.sessionId.startsWith('public-room1-') || payload.epoch !== SCOPE.clock_epoch) throw Error('public-source-authority');
  const {sessionId,epoch,module,files}=payload;
  trace('host-create-begin',{action:'init'});
  const session=await globalThis.WalkthuBasaltReactor.create({module,files},stage=>trace(stage,{action:'init'}));
  trace('host-create-end',{action:'init'});
  let handle=null,busy=false,closed=false,callId=0,transaction=null,origin=null,previousPixels=null,lastSource=null,previousEmission=null,sourceRejected=false;
  const call=command=>{const rpc=callId++;trace('kernel-call-begin',{transaction,rpc,action:command.action});const v=session.call(command);trace('kernel-call-end',{transaction,rpc,action:command.action,status:v.status});return v};
  const created=call({action:'create',mode:'mono',qualification:'unqualified-source',...SCOPE});
  if(created.status!=='created')throw Error('public-reactor-create');handle=created.handle;
  const command=detail=>call({...detail,handle,...SCOPE});
  const tracker=new VisualFeatureTracker(),adapter=new FeatureObservationAdapter({streamId:'public-room1-source-camera0'});
  function process(frame,records){
    if(closed||busy)throw Error('public-pipeline-closed-or-busy');busy=true;transaction=frame.ordinal;
    try{
      const check=c=>{if(c.id!==SCOPE.source_clock||c.epoch!==SCOPE.clock_epoch||c.unit!=='ns'||c.semantics!=='acquisition'||!(/^(0|[1-9][0-9]{0,18})$/).test(c.value)||BigInt(c.value)>9223372036854775807n)throw Error('public-raw-clock-scope')};
      check(frame.sourceClock);if(frame.frameEpoch!=='room1-camera0-q2box-v1'||frame.width!==256||frame.height!==256||lastSource!==null&&BigInt(frame.sourceClock.value)<=lastSource)throw Error('public-source-frame-scope');
      lastSource=BigInt(frame.sourceClock.value);origin??=lastSource;
      const grouped=new Map();for(const r of records){check(r.sourceClock);const k=r.sourceClock.value;if(!grouped.has(k))grouped.set(k,{});if(Object.hasOwn(grouped.get(k),r.signal))throw Error('public-duplicate-signal');grouped.get(k)[r.signal]=r.vector}
      for(const[source_ns,signals]of grouped){if(!signals.acceleration||!signals.gyroscope)throw Error('public-paired-IMU');if(command({action:'imu',source_ns,accel:signals.acceleration,gyro:signals.gyroscope}).status!=='accepted-imu')throw Error('public-IMU-rejected')}
      const available=records.at(-1)?.sourceClock.value;if(!available||BigInt(available)<=lastSource)throw Error('public-first-later-IMU-required');
      trace('jsfeat-begin',{transaction});
      const pixels=globalThis.GoWebViewVioBridge.v2.decodeGray8(frame),empty=pixels.every(v=>v===0),repeat=previousPixels!==null&&pixels.every((v,i)=>v===previousPixels[i]);previousPixels=pixels.slice();
      // Derived replay-ms is only synthetic software plumbing. Raw int64 ns remain separate above/below.
      const result=tracker.accept({frameId:'public-room1-camera0',epoch,imageTransformId:'512u16-q2box-sum-div1024-pixel-center-v1',width:256,height:256,format:'gray8',data:pixels,
        receiptClock:{id:'synthetic-source-replay-ms-NOT-host-acquisition',epoch,value:Number(lastSource-origin)/1e6,unit:'ms'},presentationClock:null,mediaClock:null,captureClock:null,nativeFrameId:null});
      const packet=adapter.accept(result),features=packet.observations.map(p=>[p.featureId,p.x,p.y]);trace('jsfeat-end',{transaction,status:result.state});
      const sourceValid=packet.provenance!==null&&!empty&&!repeat;
      const camera=command({action:'camera',source_ns:frame.sourceClock.value,capture_id:frame.readbackId,observations:[features],source_valid:sourceValid});
      let output=null;
      if(!sourceValid){if(camera.status!=='invalid'||camera.reason!=='source-failure-reset-required')throw Error('public-negative-source-gate');sourceRejected=true;closed=true}
      else{if(camera.status!=='accepted-camera')throw Error('public-camera-rejected');output=command({action:'pump'});if(output.status!=='emitted'||output.native_qualified_position!==false||output.metric_pose!==null||output.diagnostic_output?.synthetic_support_eligible!==false||output.diagnostic_output?.native_qualified_position!==false)throw Error('public-emission-contract');trace('pump-emitted',{transaction,status:output.status})}
      const watermark=output?.consumed_imu_ns==null?null:BigInt(output.consumed_imu_ns);
      let integrityValid=true;
      if(output){const d=output.diagnostic_output;try{
        const emission=BigInt(d.emission_steady_ns),receipt=BigInt(d.receipt_steady_ns);
        integrityValid=d.target_ns===frame.sourceClock.value&&d.source_clock===SCOPE.source_clock&&d.clock_epoch===SCOPE.clock_epoch&&d.frame_epoch===SCOPE.frame_epoch&&d.finite===true&&d.revision===0&&watermark>=lastSource&&watermark-lastSource<=10000000n&&BigInt(d.maximum_consumed_imu_gap_ns)<=20000000n&&emission>=0n&&receipt>=emission&&(previousEmission===null||emission>=previousEmission);
        previousEmission=emission;
      }catch{integrityValid=false}}

      return{frontendProcessed:true,consumedImuOrdinals:watermark===null?[]:records.filter(r=>BigInt(r.sourceClock.value)<=watermark).map(r=>r.ordinal),
        diagnostic:{state:result.state,reason:result.reason,observations:features.length,emitted:output?1:0,sourceRejected:!sourceValid,integrityValid},
        externalOnly:{source_ns:frame.sourceClock.value,source_camera_index:frame.ordinal,available_source_ns:available,adapter_ingested_through_ns:records.at(-1).sourceClock.value,features,frontend_state:result.state,frontend_reason:result.reason,source_valid:sourceValid,empty,repeat,camera_status:camera.status,output:output?.diagnostic_output??null}};
    }catch(error){closed=true;throw error}finally{busy=false}
  }
  function dispose(){if(busy)throw Error('public-pipeline-busy');try{const hostRetirement=retireReactor(session,{expectedSourceRejection:sourceRejected,finish:()=>command({action:'finish'})});return{disposed:true,hostRetirement}}finally{closed=true}}
  return Object.freeze({process,dispose});
}
