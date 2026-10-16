// MIT. Source replay plumbing only: no acquisition or backend-consumption claim.
import fs from 'node:fs';
import { VisualFeatureTracker } from '../visual-features/tracker.js';
import { FeatureObservationAdapter } from '../visual-features/feature-observations.js';
export function frame(data, sourceNs, originNs, ordinal) {
 const value = Number(BigInt(sourceNs) - BigInt(originNs)) / 1e6 + 1;
 const synthetic = name => ({ id: `synthetic-source-replay-${name}`, epoch: 'room1-replay-1',
  unit: 'ms', value, semantics: 'synthetic-source-replay-plumbing-not-acquisition' });
 return { frameId: 'tumvi-camera0-replay-scope', epoch: 'room1-replay-1',
  imageTransformId: '512u16-area-160x120-floor-div256-gray8-pixel-center-v1',
  width: 160, height: 120, format: 'gray8', stride: 160, data,
  nativeFrameId: null, callbackFrameId: `replay-callback-${ordinal}`, callbackSequence: ordinal,
  receiptClock: synthetic('receipt'), presentationClock: synthetic('presentation'), mediaClock: null, captureClock: null };
}
export function run(stage, control, output) {
 if (!['nominal','empty','frozen'].includes(control)) throw Error('Unknown fixed control');
 const rows = fs.readFileSync(`${stage}/camera.jsonl`, 'utf8').trim().split('\n').map(JSON.parse);
 const selected = control === 'nominal' ? rows : rows.slice(0,121);
 const pixels = fs.openSync(`${stage}/images.gray8`, 'r'), target = fs.openSync(output, 'wx');
 const tracker = new VisualFeatureTracker(), adapter = new FeatureObservationAdapter({ streamId: `jsfeat-room1-${control}-1` });
 let first, previous;const counts={};let observed=0,maxCurrent=0;
 try {for (const [ordinal,row] of selected.entries()) {
  let data=new Uint8Array(160*120);if(fs.readSync(pixels,data,0,data.length,ordinal*data.length)!==data.length)throw Error('Truncated pixels');
  if (control==='empty')data.fill(0);if(control==='frozen'){first??=data.slice();data=first.slice();}
  const repeat=previous!==undefined&&data.every((v,i)=>v===previous[i]);const empty=data.every(v=>v===0);previous=data.slice();
  const result=tracker.accept(frame(data,row.source_ns,rows[0].source_ns,ordinal));const packet=adapter.accept(result);
  counts[result.reason]=(counts[result.reason]??0)+1;if(packet.observations.length)observed++;maxCurrent=Math.max(maxCurrent,packet.observations.length);
  const record={source_ns:row.source_ns,source_camera_index:row.source_camera_index,synthetic_receipt_presentation:true,
   native_acquisition_qualified:false,adapter_ingestion_read_attempt:packet.consumedWatermark?.inputReadAttempt??null,
   frontend_state:result.state,frontend_reason:result.reason,adapter_state:packet.state,
   repeat,empty,observations:packet.observations.map(p=>[p.featureId,p.x,p.y])};
  fs.writeSync(target,JSON.stringify(record)+'\n');
 }}finally{fs.closeSync(pixels);fs.closeSync(target);}
 return {selected_queries:selected.length,observed_packets:observed,max_current_ids:maxCurrent,frontend_reasons:counts,
  native_qualified_positions:0,ground_truth_read:false,backend_consumption_claimed:false};
}
if(process.argv[1]===new URL(import.meta.url).pathname) console.log(JSON.stringify(run(...process.argv.slice(2))));
