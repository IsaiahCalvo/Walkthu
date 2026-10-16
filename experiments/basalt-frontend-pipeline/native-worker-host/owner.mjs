// SPDX-License-Identifier: MIT
/** Ordered lifetime: await startup, then actual controller close, then native asset stop. */
export function createOriginalFlowHostOwner({start,stop,create,onReady=()=>{}}){
 let startup=null,runtime=null,closing=null,retiring=false;
 function begin(){if(startup)throw Error('original-flow-owner-start-once');if(retiring)throw Error('original-flow-owner-retired');startup=(async()=>{const lease=await start();if(retiring)return;runtime=await create(lease);if(retiring)return;onReady(runtime,lease);})();void startup.catch(()=>undefined);return startup;}
 function close(){if(closing)return closing;retiring=true;closing=(async()=>{let error=null;try{if(startup)await startup;if(runtime){const result=await runtime.close();if(result?.disposed!==true)throw Error('original-flow-controller-disposal-unconfirmed');}}catch(e){error=e;}finally{try{await stop();}catch(e){error??=e;}}if(error)throw error;return{disposed:true,nativeQualified:false};})();return closing;}
 return Object.freeze({begin,close,snapshot:()=>({retiring,started:startup!==null,runtimeCreated:runtime!==null})});
}
