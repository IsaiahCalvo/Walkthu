// MIT. Public-provided research diagnostics only; no image or customer/native route.
export function createResearchJournal(url,origin,fetcher=fetch){
 const parsed=new URL(url);
 if(parsed.origin!==origin||parsed.protocol!=='http:'||parsed.hostname!=='127.0.0.1'||!/^\/inbox\/[a-f0-9-]{36}$/.test(parsed.pathname)||parsed.search||parsed.hash)throw Error('research-loopback-only');
 let busy=false,closed=false,pendingAbort=null;
 return Object.freeze({async persist(record){
  if(busy||closed)throw Error('journal-one-flight-or-retired');busy=true;
  let reader=null;const started=performance.now(),controller=new AbortController();pendingAbort=controller;const timer=setTimeout(()=>controller.abort(),5000);
  const check=()=>{const now=performance.now();if(!Number.isFinite(now)||now<started||now>=started+5000)throw Error('real-research-journal-deadline');};
  try{
   if(record.row!==null&&(!record.row||Object.keys(record.row).sort().join()!=='affines,features,input,output,provider'))throw Error('bounded-public-journal-row-shape');
   const body=JSON.stringify(record),bytes=new TextEncoder().encode(body);
   if(!bytes.length||bytes.length>1048576||'pixels'in record||!Array.isArray(record.trace)||record.trace.length>256)throw Error('bounded-public-journal');
   const sha256=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(v=>v.toString(16).padStart(2,'0')).join('');check();
   const response=await fetcher(parsed.href,{method:'POST',body:bytes,signal:controller.signal,headers:{'content-type':'application/json','x-walkthu-body-sha256':sha256},credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'});check();
   if(response.status!==200||response.headers.get('content-type')!=='application/json'||!Number.isSafeInteger(Number(response.headers.get('content-length')))||Number(response.headers.get('content-length'))<1||Number(response.headers.get('content-length'))>1024)throw Error('durable-inbox-response');
   if(!response.body)throw Error('durable-inbox-ack-body');reader=response.body.getReader();const parts=[];let total=0;while(true){const part=await reader.read();check();if(part.done)break;total+=part.value.byteLength;if(total>1024)throw Error('durable-inbox-ack-cap');parts.push(part.value);}const ackBytes=new Uint8Array(total);let at=0;for(const part of parts){ackBytes.set(part,at);at+=part.byteLength;}const ack=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(ackBytes));
   if(ack.stored!==true||ack.transportVersion!=='public-research-loopback-inbox-v2'||ack.id!==record.id||ack.sha256!==sha256)throw Error('durable-inbox-identity');
   return{id:record.id,sha256,bodyBytes:bytes.length,journalStartedMs:started,journalFinishedMs:performance.now(),journalWallMs:performance.now()-started,timeOrigin:performance.timeOrigin,realm:'original-flow-persistent-worker'};
  }catch(error){closed=true;throw error;}finally{clearTimeout(timer);controller.abort();if(reader)void reader.cancel().catch(()=>undefined);pendingAbort=null;busy=false;}
 },close(){closed=true;pendingAbort?.abort();},snapshot:()=>({busy,closed})});
}
