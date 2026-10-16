import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { resolve } from "node:path";
import { IndoorActivityTimeBinCandidate } from "../../packages/shared/src/indoor/activity-time-bin";
import type { ActivityExactSourceCoordinate, ActivityTimeBinCue, ActivityTimeBinProvenance } from "../../packages/shared/src/indoor/activity-time-bin";

const EXTERNAL="/workspace/scratch/motion-private-cadence-external";
const hash=(path:string)=>createHash("sha256").update(readFileSync(path)).digest("hex");
const ns=(value:ActivityExactSourceCoordinate|null)=>{
  if(!value)return null;
  const n=BigInt(value.numerator)*1_000_000_000n;const d=BigInt(value.denominator);
  if(n%d!==0n)throw new TypeError("public-integer-clock-became-fractional");return(n/d).toString();
};
const source=(value:ActivityTimeBinProvenance|null)=>value&&({source_clock:value.source_clock,frame_id:value.frame_id,
  epoch:value.epoch,adapter_epoch:value.adapter_epoch,clock_kind:value.clock_kind,sample_index:value.sample_index,
  timestamp_ns:value.source_time.raw.value,
  source_domain_available_ns:value.source_domain_available_time?.raw.value??null});
const project=(cue:ActivityTimeBinCue|null)=>cue&&({state:cue.state,reason:cue.reason,
  deviation_g:cue.deviation_g,periodicity:cue.periodicity,lag_bins:cue.lag_bins,query_kind:cue.query_kind,
  query_bin_end_ns:ns(cue.query_bin_end),window_start_ns:ns(cue.window_start),window_end_ns:ns(cue.window_end),
  window_samples:cue.window_samples,source_segment:cue.source_segment,
  query_source_provenance:source(cue.query_source_provenance),first_used_source_provenance:source(cue.first_used_source_provenance),
  last_used_source_provenance:source(cue.last_used_source_provenance)});
const subjects=["S024","S025","S026","S027"];
const methods=["timebin50","retained20"];

async function main(){
  if(process.argv.length!==4||process.argv[2]!=="--output")throw new TypeError("fixed-public-prefix-mode-required");
  const output=resolve(process.argv[3]);if(existsSync(output))throw new TypeError("one-shot-prefix-output-exists");
  const result={status:"pending",passed:false,rows:0,decisions:0,complete_windows:0,mismatches:0,
    maximum_absolute_feature_difference:0,feature_absolute_tolerance:1e-12,authority_violations:0,
    cases:Object.fromEntries(subjects.flatMap(subject=>methods.map(method=>[subject+":"+method,{callbacks:0,decisions:0,mismatches:0}]))),
    differences_by_field:{}as Record<string,number>,native_qualified_positions:0};
  const save=()=>writeFileSync(output,JSON.stringify(result,null,2)+"\n");save();
  try{
    const preparation=JSON.parse(readFileSync(resolve(EXTERNAL,"prefix-preparation-copy.json"),"utf8"));
    const input=resolve(EXTERNAL,"public-prefix-input.jsonl");const before=hash(input);
    if(preparation.passed!==true||preparation.generated_sha256!==before||preparation.labels_accessed!==false)
      throw new TypeError("completed-fixed-prefix-preparation-required");
    const candidates=new Map<string,IndoorActivityTimeBinCandidate>();
    const lines=createInterface({input:createReadStream(input),crlfDelay:Infinity});
    for await(const line of lines){
      result.rows++;if(result.rows>20000||Buffer.byteLength(line)>64*1024)throw new TypeError("public-prefix-input-cap");
      const row=JSON.parse(line);if(!subjects.includes(row.subject)||!methods.includes(row.method)||!Array.isArray(row.actions)||row.actions.length>2)
        throw new TypeError("unexpected-public-prefix-case");
      const key=row.subject+":"+row.method;
      if(!candidates.has(key))candidates.set(key,new IndoorActivityTimeBinCandidate(row.method==="retained20"?20:50));
      const candidate=candidates.get(key)!;let actual:ActivityTimeBinCue|null=null;
      for(const action of row.actions){
        if(action.kind==="reset")actual=candidate.resetExternal(action.reason);
        else if(action.kind==="sample"){
          const event=action.event;
          actual=candidate.accept({...event,source_time:{kind:"integer-ns",unit:"ns",value:event.timestamp_ns},
            source_domain_available_time:event.source_domain_available_ns==null?null:
              {kind:"integer-ns",unit:"ns",value:event.source_domain_available_ns}});
        }else throw new TypeError("unexpected-prefix-action");
      }
      result.cases[key].callbacks++;
      if(actual){result.decisions++;result.cases[key].decisions++;if(actual.window_end)result.complete_windows++;
        if([actual.walking_heading_rad,actual.position_m,actual.floor,actual.physical_stationary_proof,
          actual.native_hardware_qualification,actual.source_to_session_mapping].some(value=>value!==null))result.authority_violations++;
      }
      const projection=project(actual);const expected=row.expected;
      let different=false;
      const note=(field:string)=>{different=true;result.differences_by_field[field]=(result.differences_by_field[field]??0)+1;};
      if((projection===null)!==(expected===null))note("cue-availability");
      else if(projection&&expected){
        for(const field of ["deviation_g","periodicity"]as const){
          const a=projection[field];const b=expected[field];
          if(a===null||b===null){if(a!==b)note(field);}
          else if(typeof a!=="number"||typeof b!=="number"||!Number.isFinite(a)||!Number.isFinite(b))note(field);
          else{const delta=Math.abs(a-b);result.maximum_absolute_feature_difference=Math.max(result.maximum_absolute_feature_difference,delta);
            if(delta>1e-12)note(field);}
        }
        for(const field of ["state","reason","lag_bins","query_kind","query_bin_end_ns","window_start_ns","window_end_ns",
          "window_samples","source_segment","query_source_provenance","first_used_source_provenance","last_used_source_provenance"]as const){
          if(JSON.stringify(projection[field])!==JSON.stringify(expected[field]))note(field);
        }
      }
      if(different){result.mismatches++;result.cases[key].mismatches++;}
    }
    if(hash(input)!==before)throw new TypeError("public-prefix-input-changed");
    if(result.rows!==preparation.generated_rows||Object.values(result.cases).some(value=>value.callbacks===0))
      throw new TypeError("missing-declared-prefix-case");
    result.status="complete";result.passed=result.mismatches===0&&result.authority_violations===0;save();
  }catch(error){result.status="failed";save();throw error;}
  console.log(JSON.stringify({status:result.status,passed:result.passed,callbacks:result.rows,mismatches:result.mismatches}));
  process.exitCode=result.passed?0:1;
}
main().catch(()=>{console.error(JSON.stringify({status:"failed",failure:"public-prefix-failed"}));process.exitCode=1;});
