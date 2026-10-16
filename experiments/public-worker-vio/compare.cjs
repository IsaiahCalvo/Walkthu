// MIT. External-only exact causal comparison after every candidate exits. No truth/fit API.
const fs=require('node:fs'),path=require('node:path');
const INPUT=['source_ns','source_camera_index','available_source_ns','adapter_ingested_through_ns','features','frontend_state','frontend_reason','source_valid','empty','repeat','camera_status'];
const OUTPUT=['target_ns','consumed_imu_ns','revision','capture_id','source_clock','clock_epoch','frame_epoch','frame','units','sensor_to_host_mapping','native_build','physical_up_qualification','support_count','persistent_ids','pixel_bbox_area_ratio','source_valid','source_integrity_basis','support_lost','synthetic_support_eligible','native_qualified_position','finite','graph_health','optimizer_health','maximum_consumed_imu_gap_ns','position','quaternion_wxyz'];
function logical(v){if(!v||!INPUT.every(k=>Object.hasOwn(v,k))||!v.output||!OUTPUT.every(k=>Object.hasOwn(v.output,k)))throw Error('complete-logical-prefix-row-required');return{...Object.fromEntries(INPUT.map(k=>[k,v[k]])),output:Object.fromEntries(OUTPUT.map(k=>[k,v.output[k]]))}}
function compareRows(full,prefix){
 const result={expected:20,full_rows:full.length,prefix_rows:prefix.length,compared:0,mismatches:[],passed:false,excluded_fields:['emission_steady_ns','receipt_steady_ns'],truth_read:false,fit:'none'};
 for(let i=0;i<20;i++){
  if(!full[i]||!prefix[i]){result.mismatches.push({index:i,reason:'missing-row'});continue}
  try{const a=logical(full[i]),b=logical(prefix[i]);if(JSON.stringify(a)!==JSON.stringify(b))result.mismatches.push({index:i,reason:'logical-field-mismatch'});result.compared++}catch(e){result.mismatches.push({index:i,reason:e.message})}
 }
 result.passed=full.length===40&&prefix.length===20&&result.compared===20&&!result.mismatches.length;return result;
}
function compareInputs(full,prefix){const fields=['index','source_ns','available_source_ns','source_image_sha256','transformed_pixels_sha256','records','source_imu_records_sha256'];return{expected:20,passed:full.length===40&&prefix.length===20&&prefix.every((v,i)=>fields.every(k=>Object.hasOwn(v,k)&&v[k]===full[i]?.[k]))}}
function compare(folder){const read=name=>{const file=path.join(folder,name+(name.endsWith('-input-identities')?'.jsonl':'-raw.jsonl'));if(!fs.existsSync(file))return[];const b=fs.readFileSync(file);if(b.length>4*1024*1024)throw Error('raw-comparison-file-cap');return b.toString().split('\n').filter(Boolean).map(JSON.parse)};const value=compareRows(read('nominal'),read('prefix'));value.inputs=compareInputs(read('nominal-input-identities'),read('prefix-input-identities'));value.passed=value.passed&&value.inputs.passed;return value}
module.exports={compare,compareRows,compareInputs,logical,INPUT,OUTPUT};
