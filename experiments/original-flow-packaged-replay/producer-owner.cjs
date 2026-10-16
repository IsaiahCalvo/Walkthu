// SPDX-License-Identifier: MIT
// Own the close event before any frame awaits; signal termination is terminal too.
function ownProducer(child){
 let observed=false,resolveClose,stopping=null;const closed=new Promise(resolve=>{resolveClose=resolve;});
 child.once('close',(code,signal)=>{observed=true;resolveClose({exitCode:code,signalCode:signal});});
 const wait=async(ms)=>{let timer;try{return await Promise.race([closed,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('producer-stop-unknown')),ms);})]);}finally{clearTimeout(timer);}};
 return{closed,
  stop(){if(stopping)return stopping;stopping=(async()=>{if(observed)return closed;
   // A signaled process has null exitCode and a non-null signalCode. Do not
   // signal it again or install a late listener that misses its close event.
   if(child.exitCode===null&&child.signalCode===null)child.kill('SIGTERM');
   try{return await wait(1000);}catch(error){if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');return await wait(1000);}
  })();return stopping;}
 };
}
module.exports={ownProducer};
