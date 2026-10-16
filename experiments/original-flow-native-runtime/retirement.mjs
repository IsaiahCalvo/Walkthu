// SPDX-License-Identifier: MIT
import {retireReactor} from '../public-worker-vio/retirement.mjs';
/** All owners are attempted independently. A fulfilled transport/dispose promise
 * is required; mounting, cancellation and timeout cannot manufacture this receipt. */
export async function retireOriginalFlowOwners({frontend,backend,finish,expectedSourceRejection=false}){
 const results=await Promise.allSettled([
  (async()=>{if(!frontend)return null;const before=frontend.snapshot();const response=await frontend.dispose();const after=frontend.snapshot();
   if(response?.disposed!==true||!['active','disposed','poisoned'].includes(before.state)||!['disposed','poisoned'].includes(after.state)||before.state==='poisoned'&&after.state!=='poisoned')throw Error('original-flow-retirement');
   return{before:before.state,after:after.state,noPoisonedAbiReentry:true};})(),
  (async()=>{if(!backend)return null;try{return retireReactor(backend,{expectedSourceRejection,finish});}catch(error){try{await backend.dispose();}catch{}throw error;}})()
 ]);
 if(results.some(r=>r.status!=='fulfilled'))throw Error('original-flow-owner-retirement-unconfirmed');
 return Object.freeze({disposed:true,frontendRetirement:results[0].value,hostRetirement:results[1].value,nativeQualified:false});
}
