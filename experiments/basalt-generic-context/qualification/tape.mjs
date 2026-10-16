// Original MIT. Qualification-only exact THREE-file ABI tape, never a pose gate.
import fs from 'node:fs';
import crypto from 'node:crypto';
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
export function openGenericTape(file,{moduleSha256,hostSha256,files}) {
  if (Object.keys(files).sort().join() !== 'calibration.json,config.json,generic-context.json' ||
      Object.entries(files).some(([name,text]) => typeof text !== 'string' || Buffer.byteLength(text) > (name==='generic-context.json'?8192:65536))) throw Error('exact-three-file-qualification-tape');
  const fd=fs.openSync(file,'wx'),digest=crypto.createHash('sha256');let bytes=0,ordinal=0,closed=false;
  const write = value => {
    if(closed)throw Error('tape-closed');
    const data=Buffer.from(JSON.stringify(value,(_key,item)=>{
      if(typeof item==='number'&&!Number.isFinite(item)||['undefined','bigint','function','symbol'].includes(typeof item))throw Error('non-JSON-exact-call');return item;
    })+'\n');
    if(data.length>1048576||bytes+data.length>32*1024*1024)throw Error('bounded-tape');
    if(fs.writeSync(fd,data)!==data.length)throw Error('incomplete-precall-tape');
    bytes+=data.length;digest.update(data);
  };
  try{write({kind:'header',format:'basalt-generic-context-qualification-tape-v1',qualificationOnly:true,productionRegistryAdmitted:false,moduleSha256,hostSha256,files,fileSha256:Object.fromEntries(Object.entries(files).map(([k,v])=>[k,sha(v)]))});}
  catch(error){fs.closeSync(fd);throw error;}
  return {
    beforeCall(input){write({kind:'call',ordinal,input});ordinal++;},
    close(status,retirement){
      try{write({kind:'footer',status,callCount:ordinal,retirement,internalHostDisposeIsNotWrapperCall:true});}
      finally{closed=true;fs.closeSync(fd);}
      return{bytes,sha256:digest.digest('hex'),callCount:ordinal,status};
    },
  };
}
