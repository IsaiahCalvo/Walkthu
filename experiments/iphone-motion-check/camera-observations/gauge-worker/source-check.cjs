'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
function checkWorkerSource(){
 const root=path.resolve(__dirname,'../../../..'),manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'worker-source.json'),'utf8'));
 const sha=body=>crypto.createHash('sha256').update(body).digest('hex');
 for(const[file,expected]of Object.entries(manifest.inputs))if(sha(fs.readFileSync(path.join(root,file)))!==expected)throw Error(`Stale camera worker input: ${file}`);
 const moduleBody=fs.readFileSync(path.join(__dirname,'worker-program.js'));
 if(sha(moduleBody)!==manifest.moduleSha256)throw Error('Camera worker module source mismatch');
 const match=moduleBody.toString().match(/export const WORKER_PROGRAM=(.*);\nexport const WORKER_PROGRAM_SHA256=(.*);\n$/);
 if(!match)throw Error('Camera worker module shape');
 const program=JSON.parse(match[1]);if(sha(program)!==manifest.programSha256||JSON.parse(match[2])!==manifest.programSha256||Buffer.byteLength(program)!==manifest.programBytes)throw Error('Camera worker program mismatch');
 return manifest.programSha256;
}
function checkWorkerDependency(directory){
 const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'webview-dependency.json'),'utf8'));
 const installed=JSON.parse(fs.readFileSync(path.join(directory,'package.json'),'utf8'));
 if(installed.name!==manifest.name||installed.version!==manifest.version)throw Error('Exact SDK57 WebView13.16.1 required');
 for(const[file,expected]of Object.entries(manifest.files)){
  const body=fs.readFileSync(path.join(directory,file));
  if(crypto.createHash('sha256').update(body).digest('hex')!==expected)throw Error(`SDK57 WebView package source mismatch: ${file}`);
 }
 return manifest.version;
}
module.exports={checkWorkerSource,checkWorkerDependency};
