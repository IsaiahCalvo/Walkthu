/** MIT. Comparison-only exact independently held owner/processing labels; raw remains untouched. */
import {normalizeCausalSourceJSON} from '../normalize.mjs';
export function normalizeHeldCohort(row,binding){
 const expected=binding.options.processingImplementationSha256;
 if(row.input.processingImplementationSha256!==expected||row.providedSource.processingSha256!==expected)throw Error('foreign-held-processing');
 const normalized=JSON.parse(normalizeCausalSourceJSON(row,binding));
 return JSON.stringify(normalized,(key,value)=>{
  if(key==='processingImplementationSha256'||key==='processingSha256'){
   if(value!==expected)throw Error('foreign-processing-in-source-or-output');
   return 'independently-held-count-only-processing';
  }
  if(key==='scopeKey'){
   const scope=JSON.parse(value);
   if(scope.length!==6||scope[3]!==expected)throw Error('foreign-normalized-lineage-processing');
   scope[3]='independently-held-count-only-processing';
   return JSON.stringify(scope);
  }
  return value;
 });
}
