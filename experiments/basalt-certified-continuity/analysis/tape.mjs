// SPDX-License-Identifier: MIT
// Decode independently sealed input calls only; no estimator or pixel/IMU numerical work.
import crypto from 'node:crypto';
const sha=x=>crypto.createHash('sha256').update(x).digest('hex'),need=(v,r)=>{if(!v)throw Error(r);};
export function decodeTape(text,expected,expectedFrames=601){
 need(Buffer.byteLength(text)<=32*1024*1024,'tape-byte-cap');const records=text.trimEnd().split('\n').map(s=>{need(Buffer.byteLength(s)<=1048576,'tape-line-cap');return JSON.parse(s);});
 need(records.length<=20002,'tape-call-cap');const h=records.shift(),footer=records.pop();
 need(h?.kind==='header'&&h.format==='walkthu-basalt-abi-tape-v1'&&h.moduleSha256===expected.artifact_sha256&&h.hostSha256===expected.host_sha256,'exact-actual-tape-header');
 need(footer?.kind==='footer'&&footer.status==='completed-exact-continuity-source-replay'&&footer.callCount===records.length&&footer.hostRetirement?.disposed===true,'complete-actual-tape-footer');
 need(Object.keys(h.files??{}).sort().join()==='calibration.json,config.json','exact-loaded-tape-files');
 for(const [k,d]of [['calibration.json',expected.calibration_sha256],['config.json',expected.config_sha256]])need(typeof h.files[k]==='string'&&Buffer.byteLength(h.files[k])<=65536&&sha(h.files[k])===d&&h.fileSha256[k]===d,'actual-tape-model-bytes');
 let create=null,lastImu=null,pending=null,finished=false;const frames=[];
 const ns=x=>{need(typeof x==='string'&&/^(0|[1-9][0-9]{0,18})$/.test(x)&&BigInt(x)<=9223372036854775807n,'canonical-tape-ns');return BigInt(x);};
 for(let ordinal=0;ordinal<records.length;ordinal++){
  const row=records[ordinal],v=row.input;need(row.kind==='call'&&row.ordinal===ordinal&&v&&typeof v==='object'&&!Array.isArray(v)&&!finished,'ordered-actual-tape-call');
  if(!create){need(ordinal===0&&v.action==='create'&&v.mode==='mono'&&v.qualification==='unqualified-source','actual-mono-create-first');create=v;continue;}
  for(const k of ['source_clock','clock_epoch','frame_epoch'])need(v[k]===create[k]&&v[k]===expected[k],'actual-input-scope');need(v.handle===expected.handle,'actual-input-handle');
  if(v.action==='imu'){need(pending===null&&(lastImu===null||ns(v.source_ns)>ns(lastImu)),'ordered-pre-camera-IMU');lastImu=v.source_ns;}
  else if(v.action==='camera'){need(pending===null&&lastImu!==null&&v.source_valid===true&&ns(lastImu)>ns(v.source_ns),'camera-requires-observed-first-later-IMU');pending={camera:v,latestImuNs:lastImu};}
  else if(v.action==='pump'){need(pending!==null,'one-pump-per-camera');frames.push(pending);pending=null;}
  else if(v.action==='finish'){need(pending===null&&ordinal===records.length-1,'actual-terminal-finish');finished=true;}
  else throw Error('unexpected-tape-action');
 }
 need(create&&finished&&frames.length===expectedFrames,'complete-fixed-frame-denominator');
 return {frames,loadedFiles:h.files,create};
}
