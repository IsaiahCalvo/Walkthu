/** MIT. Sealed data equality only. No image decoding or solver calls. */
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createPublicOrdinalInput as oldBinding} from '../adapter.mjs';
import {createPublicOrdinalInput as newBinding} from './adapter.mjs';
import {normalizeHeldCohort} from './comparison.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const [out,baselineFile,newPlanFile]=process.argv.slice(2);
const baseline=JSON.parse(readFileSync(baselineFile)),oldPlanRaw=readFileSync(baseline.plan.path);
if(sha(oldPlanRaw)!==baseline.plan.sha256)throw Error('old-completed-plan');
const previous=JSON.parse(oldPlanRaw),current=JSON.parse(readFileSync(newPlanFile));
const counts={empty:1,frozen:2,prefix:61,nominal:121},cases=[];
for(const [name,count] of Object.entries(counts)){
 const seal=baseline.raw[name],bytes=readFileSync(seal.path);
 if(bytes.length!==seal.bytes||sha(bytes)!==seal.sha256)throw Error('exact-old-raw-seal');
 const original=bytes.toString('utf8').trimEnd().split('\n'),next=readFileSync(out+'/'+name+'.jsonl','utf8').trimEnd().split('\n');
 if(original.length!==count||next.length<(name==='prefix'?301:name==='nominal'?601:count))throw Error('cross-result-count');
 const before=oldBinding(previous,name),after=newBinding(current,name);
 try{
  for(let i=0;i<count;i++)if(normalizeHeldCohort(JSON.parse(original[i]),before)!==normalizeHeldCohort(JSON.parse(next[i]),after))throw Error('old-prefix-current-record-mismatch');
 }finally{before.close();after.close();}
 cases.push({name,compared:count,fullRecordEqualAfterHeldOwnerAndProcessingOnly:true});
}
writeFileSync(out+'/old185-cross-result-equality.json',JSON.stringify({schema:'provided-streaming320-long601-old185-equality/v1',cases,total:185,rawRewritten:false,onlyIndependentlyHeldOwnerAndCountProcessingNormalized:true})+'\n',{flag:'wx'});
console.log(JSON.stringify({old185_full_records_equal:true,raw_rows_or_values_printed:false}));
