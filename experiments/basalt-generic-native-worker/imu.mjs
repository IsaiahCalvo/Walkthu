// Original MIT. Independent raw streams; no nearest-time pairing, extrapolation or timestamp rewrite.
import { own, text, tuple, integer, ns, reported, freeze, array } from '../native-worker-vio/data.mjs';
import {createImuLossAdmission} from './imu-loss-admission.mjs';
// Reports describe source software only. They never prove lossless acquisition,
// execution of native code, calibration, or consumption of a raw ABI record.
function transportDiagnostic(diagnostics,key,expected) {
 const descriptor=Object.getOwnPropertyDescriptor(diagnostics,key);
 if(!descriptor)return freeze({state:'unknown',value:null,reason:'not-reported'});
 if(!('value'in descriptor))return freeze({state:'failed',value:null,reason:'invalid-native-field'});
 try {
  const report=descriptor.value,state=own(report,'state'),value=own(report,'value'),reason=own(report,'reason');
  if(state==='reported'&&value===expected&&reason==='native-reported')return freeze({state,value,reason});
  if(state==='unknown'&&value===null&&['not-reported','explicit-null'].includes(reason))return freeze({state,value,reason});
  if(state==='failed'&&value===null&&reason==='invalid-native-field')return freeze({state,value,reason});
 }catch{}
 return freeze({state:'failed',value:null,reason:'invalid-native-field'});
}
function transportReport(batch) {
 const diagnostics=own(batch,'nativeDiagnostics');
 return freeze({imuTransportPolicy:transportDiagnostic(diagnostics,'imuTransportPolicy','retain-pending-32/v1'),pendingImuCapacity:transportDiagnostic(diagnostics,'pendingImuCapacity',32)});
}
function consumedTransportReports(consumedGrid) {
 const byOrdinal=new Map();
 for(const grid of consumedGrid)for(const row of grid.sourceTransportRecords){
  const previous=byOrdinal.get(row.observationOrdinal);
  if(previous&&previous!==row.report)throw Error('imu-contributing-transport-report-conflict');
  byOrdinal.set(row.observationOrdinal,row.report);
 }
 const groups=new Map(),keys=new Map();
 for(const [ordinal,report]of [...byOrdinal].sort((a,b)=>a[0]-b[0])){
  let key=keys.get(report);if(key===undefined){key=JSON.stringify(report);keys.set(report,key);}
  if(!groups.has(key))groups.set(key,{...report,observationOrdinals:[]});
  groups.get(key).observationOrdinals.push(ordinal);
 }
 return freeze({protocol:'native-contributing-imu-transport-reports/v1',authority:'native-reported-software-transport-not-acquisition-proof',groups:[...groups.values()]});
}
export function createImuSynchronizer(profile) {
 const lossAdmission=createImuLossAdmission(profile);
 let accel=[],gyro=[],raw=[],closed=false,lastOrdinal=-1,last={accelerometer:null,gyroscope:null},pending=null,gridLast=null,submitted=[],previousWatermark=null;
 const gap=ns(profile.interpolation.maxSourceGapNs),lag=ns(profile.interpolation.maxFirstLaterLagNs);
 const fail=reason=>{lossAdmission.close();closed=true;throw Error(reason);};
 function ingest(batch) {
  if(closed||pending)throw Error('imu-closed-or-transaction-outstanding');
  try {
   if(own(batch,'sessionEpoch')!==profile.sessionEpoch)throw Error('imu-session');
   const proposedAdmission=lossAdmission.preview(batch);
   const samples=array(own(batch,'samples'),32);if(samples.length<1||raw.length+samples.length>128)throw Error('imu-source-buffer-cap-no-drop');
   // Validate the whole owned batch before committing any source order.
   const ownedTransportReport=transportReport(batch),records=[],next={...last};let ordinal=lastOrdinal;
   for(let i=0;i<samples.length;i++){
    const s=samples[i],kind=own(s,'kind');if(!['accelerometer','gyroscope'].includes(kind))throw Error('imu-kind');
    const timestampNs=own(s,'timestampNs'),time=ns(timestampNs),receiptElapsedRealtimeNs=own(s,'receiptElapsedRealtimeNs');if(time<1n||ns(receiptElapsedRealtimeNs)<time)throw Error('imu-native-clock-order');
    if(next[kind]!==null&&(time<=next[kind]||time-next[kind]>gap))throw Error('imu-raw-clock-gap-or-order');next[kind]=time;
    const registrationId=reported(own(s,'registrationId'),text),registrationEpoch=reported(own(s,'registrationEpoch'),text),observationOrdinal=reported(own(s,'observationOrdinal'),v=>integer(v,1));
    if(observationOrdinal<=ordinal||registrationEpoch!==profile.registration.epoch||registrationId!==profile.registration[kind==='accelerometer'?'accelerometerId':'gyroscopeId'])throw Error('imu-registration-or-ordinal-reset');ordinal=observationOrdinal;
    if(own(s,'coordinateFrame')!=='android-sensor-device'||own(s,'unit')!==(kind==='accelerometer'?'m/s2':'rad/s')||own(s,'gravityIncluded')!==(kind==='accelerometer'?true:null))throw Error('imu-units-or-axes');
    const evidence=freeze({kind,rawSensorTimestampNs:timestampNs,rawReceiptElapsedRealtimeNs:receiptElapsedRealtimeNs,registrationId,registrationEpoch,observationOrdinal,unit:s.unit,coordinateFrame:s.coordinateFrame,registrationEvidence:'api-reported-not-physical-attestation'});
    const record=freeze({evidence,transportReport:ownedTransportReport,kind,timestampNs,receiptElapsedRealtimeNs,values:tuple(own(s,'values'),3),registrationId,registrationEpoch,observationOrdinal,unit:s.unit,gravityIncluded:s.gravityIncluded,coordinateFrame:s.coordinateFrame,accuracyRaw:integer(own(s,'accuracyRaw'),-1,3)});records.push(record);
   }
   lossAdmission.commit(proposedAdmission);last=next;lastOrdinal=ordinal;raw.push(...records);for(const r of records)(r.kind==='accelerometer'?accel:gyro).push(r);
   return freeze({stage:'owned-source-buffer-only',records:records.length,backendConsumed:false});
  }catch(e){return fail(e.message);}
 }
 function prepare(targetNs) {
  if(closed||pending)throw Error('imu-closed-or-transaction-outstanding');const target=ns(targetNs);
  if(!accel.length||!gyro.length)return null;
  const firstAccel=ns(accel[0].timestampNs),bootstrap=gyro.filter(g=>gridLast===null&&ns(g.timestampNs)<firstAccel),candidates=gyro.filter(g=>ns(g.timestampNs)>=firstAccel&&(gridLast===null||ns(g.timestampNs)>gridLast));
  const later=candidates.findIndex(g=>ns(g.timestampNs)>target);if(later<0)return null;
  const selected=candidates.slice(0,later+1);if(ns(selected.at(-1).timestampNs)-target>lag)return fail('first-later-imu-lag');
  const grid=[];
  for(const g of selected){const t=ns(g.timestampNs);let lo=null,hi=null;for(const a of accel){const v=ns(a.timestampNs);if(v<=t)lo=a;if(v>=t){hi=a;break;}}
   if(!lo||!hi)return null;
   const left=ns(lo.timestampNs),right=ns(hi.timestampNs);if(right-left>gap)return fail('accel-bracket-gap');
   const numerator=t-left,denominator=right-left,ratio=denominator===0n?0:Number(numerator)/Number(denominator);
   const values=lo.values.map((v,i)=>v+(hi.values[i]-v)*ratio);if(values.some(v=>!Number.isFinite(v)))return fail('interpolated-vector-nonfinite');
   grid.push(freeze({sourceTransportRecords:[g,lo,hi].map(r=>({observationOrdinal:r.observationOrdinal,report:r.transportReport})),sourceRecords:[g.evidence,lo.evidence,hi.evidence],sourceNs:g.timestampNs,accel:values,gyro:g.values,dependencies:{gyroOrdinal:g.observationOrdinal,accelLeftOrdinal:lo.observationOrdinal,accelRightOrdinal:hi.observationOrdinal,numeratorNs:numerator.toString(),denominatorNs:denominator.toString()}}));
  }
  if(!grid.length||gridLast===null&&grid.every(g=>ns(g.sourceNs)>target))return null;
  const used=new Set(grid.flatMap(g=>[g.dependencies.gyroOrdinal,g.dependencies.accelLeftOrdinal,g.dependencies.accelRightOrdinal]));
  const dependencies=raw.filter(r=>used.has(r.observationOrdinal)),available=dependencies.reduce((v,r)=>ns(r.timestampNs)>v?ns(r.timestampNs):v,0n);if(available-target>gap)return fail('source-bracket-availability-cap');if(submitted.length+grid.length>64)return fail('unconsumed-derived-grid-cap');
  pending=freeze({targetNs,grid,rawDependencies:dependencies,bootstrapUnknownOrdinals:bootstrap.map(r=>r.observationOrdinal),availableSourceNs:available.toString(),sourceClockModel:profile.declaration.clock});return pending;
 }
 function commit(consumedNs) {
  if(closed||!pending)throw Error('no-imu-transaction');
  const watermark=ns(consumedNs),end=ns(pending.grid.at(-1).sourceNs),target=ns(pending.targetNs);
  if(watermark<target||watermark>end||watermark-target>10000000n||previousWatermark!==null&&watermark<previousWatermark)return fail('actual-consumed-watermark-invalid');
  submitted.push(...pending.grid);const consumedGrid=submitted.filter(g=>ns(g.sourceNs)<=watermark);submitted=submitted.filter(g=>ns(g.sourceNs)>watermark);previousWatermark=watermark;const used=new Set(consumedGrid.flatMap(g=>[g.dependencies.gyroOrdinal,g.dependencies.accelLeftOrdinal,g.dependencies.accelRightOrdinal]));
  const sources=new Map();for(const g of consumedGrid)for(const source of g.sourceRecords)sources.set(source.observationOrdinal,source);
  const result=freeze({contributingNativeTransportReports:consumedTransportReports(consumedGrid),contributingNativeSources:[...sources.values()].sort((a,b)=>a.observationOrdinal-b.observationOrdinal),backendConsumedGridTimes:consumedGrid.map(g=>g.sourceNs),contributingNativeOrdinals:[...used].sort((a,b)=>a-b),bootstrapUnknownOrdinals:pending.bootstrapUnknownOrdinals,meaning:'native-records-are-dependencies-of-actual-consumed-derived-grid-not-raw-ABI-pop-attestation'});
  gridLast=end;gyro=gyro.filter(r=>ns(r.timestampNs)>end);
  let anchor=null;for(const a of accel)if(ns(a.timestampNs)<=end)anchor=a;
  accel=accel.filter(r=>r===anchor||ns(r.timestampNs)>end);const keep=new Set([...accel,...gyro].map(r=>r.observationOrdinal));raw=raw.filter(r=>keep.has(r.observationOrdinal));pending=null;return result;
 }
 return Object.freeze({observeStartupImu:batch=>{if(closed)throw Error('imu-closed-or-transaction-outstanding');return lossAdmission.observeStartup(batch);},imuLossState:()=>lossAdmission.snapshot(),importStartupWitness:value=>lossAdmission.importWitness(value),bindRuntimeOwner:value=>lossAdmission.bindRuntimeOwner(value),imuLossAdmission:()=>lossAdmission.evidence(),ingest,prepare,commit,hasInitialPastGrid(targetNs){const target=ns(targetNs);return gridLast!==null||accel.length>0&&gyro.some(g=>ns(g.timestampNs)>=ns(accel[0].timestampNs)&&ns(g.timestampNs)<=target);},close(){lossAdmission.close();closed=true;pending=null;raw=[];accel=[];gyro=[];submitted=[];},snapshot:()=>freeze({closed,ownedRecords:raw.length,unconsumedGrid:submitted.length,pending:pending!==null,lastGridNs:gridLast?.toString()??null})});
}
