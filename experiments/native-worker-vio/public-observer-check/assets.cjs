// MIT bounded real loopback HTTP asset delivery. Browser/Worker use standard HTTP fetch APIs.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
async function serve({module,entry,worker,contract,bridge,trace,cases,traceBatches},folder){
 const html=names=>Buffer.from('<!doctype html><meta charset="utf-8"><title>Local public Worker regression</title><link rel="icon" href="data:,">'+names.map(n=>'<script src="/'+n+'"></script>').join(''));
 const assets=new Map([['/reactor.wasm',{bytes:module,mime:'application/wasm'}],['/entry.js',{bytes:entry,mime:'text/javascript'}],['/worker.js',{bytes:worker,mime:'text/javascript'}],['/contract.js',{bytes:contract,mime:'text/javascript'}],['/bridge.js',{bytes:bridge,mime:'text/javascript'}],['/trace.js',{bytes:trace,mime:'text/javascript'}],['/cases.js',{bytes:cases,mime:'text/javascript'}],['/trace-batches.js',{bytes:traceBatches,mime:'text/javascript'}],['/page.html',{bytes:html(['contract.js','bridge.js','trace.js','cases.js','trace-batches.js']),mime:'text/html'}],['/frame.html',{bytes:html(['contract.js','bridge.js','entry.js']),mime:'text/html'}]]);
 for(const[p,v]of assets)if(v.bytes.length>(p==='/reactor.wasm'?64*1024*1024:1024*1024))throw Error('asset-size-cap');
 const receipts=[];let active=0,unexpected=0;const sockets=new Set();
 const server=http.createServer((request,response)=>{
  const item=assets.get(request.url);if(request.method!=='GET'||!item||receipts.length>=64){unexpected++;response.writeHead(403);response.end();return}
  receipts.push({ordinal:receipts.length,path:request.url,bytes:item.bytes.length,sha256:crypto.createHash('sha256').update(item.bytes).digest('hex')});active++;
  response.once('close',()=>active--);response.writeHead(200,{'Content-Type':item.mime,'Content-Length':String(item.bytes.length),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});response.end(item.bytes);
 });
 server.on('connection',socket=>{if(sockets.size>=16){socket.destroy();return}sockets.add(socket);socket.on('close',()=>sockets.delete(socket))});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 const origin='http://127.0.0.1:'+server.address().port;
 return{origin,allowedPaths:[...assets.keys()],snapshot:()=>({requests:receipts.length,unexpected,active,receipts:[...receipts]}),
  async close(){for(const socket of sockets)socket.destroy();await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));fs.writeFileSync(path.join(folder,'asset-requests.json'),JSON.stringify({origin,requests:receipts,unexpected,active},null,2)+'\n');if(active||unexpected)throw Error('asset-server-cleanup-or-unexpected-request')}
 };
}
module.exports={serve};
