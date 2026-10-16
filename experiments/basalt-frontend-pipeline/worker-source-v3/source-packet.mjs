// MIT. Public-source research packet only; no native acquisition or calibration authority.
export async function fetchSourcePacket(descriptor,origin,trace=()=>{},fetcher=fetch){
 if(!descriptor||Object.keys(descriptor).sort().join()!=='bytes,index,sha256,url'||!Number.isSafeInteger(descriptor.index)||descriptor.index<0||descriptor.index>200||!Number.isSafeInteger(descriptor.bytes)||descriptor.bytes<76805||descriptor.bytes>93188||!/^[0-9a-f]{64}$/.test(descriptor.sha256))throw Error('bounded-source-descriptor');
 const url=new URL(descriptor.url);
 if(url.origin!==origin||url.protocol!=='http:'||url.hostname!=='127.0.0.1'||!/^\/source\/[0-9a-f-]{36}\/\d+$/.test(url.pathname)||url.search||url.hash||url.username||url.password)throw Error('source-loopback-authority');
 const start=performance.now(),controller=new AbortController();let reader,last=start;
 const check=()=>{const now=performance.now();if(!Number.isFinite(now)||now<last||now>=start+900)throw Error('source-fetch-deadline-or-clock');last=now;};
 const timer=setTimeout(()=>controller.abort(),900);
 try{
  trace('source-fetch-begin');const response=await fetcher(url.href,{signal:controller.signal,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});check();
  if(response.status!==200||response.headers.get('content-type')!=='application/octet-stream'||response.headers.get('content-length')!==String(descriptor.bytes)||!response.body)throw Error('source-response-size-or-MIME');
  const bytes=new Uint8Array(descriptor.bytes);let at=0;reader=response.body.getReader();
  for(;;){const next=await reader.read();check();if(next.done)break;if(!(next.value instanceof Uint8Array)||next.value.length>bytes.length-at)throw Error('source-stream-cap');bytes.set(next.value,at);at+=next.value.length;}
  if(at!==bytes.length)throw Error('source-truncated');trace('source-fetch-end');
  const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(v=>v.toString(16).padStart(2,'0')).join('');check();if(digest!==descriptor.sha256)throw Error('source-content-hash');
  trace('source-decode-begin');const n=new DataView(bytes.buffer).getUint32(0,true);if(n<1||n>16384||n+4+76800!==bytes.length)throw Error('source-header-size');
  const header=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(4,4+n)));if(header.source_camera_index!==descriptor.index||header.bytes!==76800)throw Error('source-header-identity');
  const pixels=bytes.subarray(4+n);check();trace('source-decode-end');return{header,pixels};
 }finally{clearTimeout(timer);controller.abort();if(reader)void reader.cancel().catch(()=>undefined);}
}
