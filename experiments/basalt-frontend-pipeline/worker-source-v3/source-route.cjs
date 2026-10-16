// MIT. Exactly one current public-source body, no queue/prefetch/upload path.
const crypto=require('node:crypto');
function createSourceRoute(){let current=null,closed=false,published=0,served=0,finished=0;
 return Object.freeze({
 publish(header,pixels,origin){if(closed||current||!Buffer.isBuffer(pixels)||pixels.length!==76800||!Number.isSafeInteger(header.source_camera_index)||header.source_camera_index<0||header.source_camera_index>200||header.bytes!==76800)throw Error('one-current-source-packet');const text=Buffer.from(JSON.stringify(header));if(text.length<1||text.length>16384)throw Error('source-header-cap');const n=Buffer.alloc(4);n.writeUInt32LE(text.length);const body=Buffer.concat([n,text,pixels]),route='/source/'+crypto.randomUUID()+'/'+header.source_camera_index;current={body,route,served:false,index:header.source_camera_index};published++;return{url:origin+route,bytes:body.length,sha256:crypto.createHash('sha256').update(body).digest('hex'),index:current.index};},
 receive(req,res){if(!current||req.url!==current.route)return false;if(closed||req.method!=='GET'||current.served){res.writeHead(409);res.end();return true;}current.served=true;served++;res.writeHead(200,{'content-type':'application/octet-stream','content-length':current.body.length,'cache-control':'no-store','x-content-type-options':'nosniff'});res.end(current.body);return true;},
 finish(index){if(!current||!current.served||current.index!==index)throw Error('source-served-and-durable-required');current=null;finished++;},
 close(){closed=true;const unfinished=Number(current!==null);current=null;return{closed,published,served,finished,unfinished};}
 });
}
module.exports={createSourceRoute};
