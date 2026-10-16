// Original MIT. Bounded JS asset bundle only; never compiles native code or executes a target/module.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const HERE=__dirname,ROOT=path.resolve(HERE,'../..'),esbuild=require('/workspace/Walkthu/node_modules/esbuild');
const WASI='/workspace/scratch/basalt-vio-browser-external/source/src/index.ts';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
async function build(folder){
 if(fs.existsSync(folder))throw Error('fresh-native-asset-output-required');fs.mkdirSync(folder,{recursive:true});
 const source={...JSON.parse(fs.readFileSync(path.join(HERE,'source-freeze.json')))};
 const known=new Map([...source.control_inputs,...source.runtime_source_declarations,...(source.additional_runtime_inputs??[])].map(p=>[path.resolve(p.path),p]));
 const buildOne=async(name,entry)=>{
  const r=await esbuild.build({absWorkingDir:ROOT,entryPoints:[path.join(HERE,entry)],bundle:true,write:false,metafile:true,format:'iife',platform:'browser',target:['es2022'],alias:{'walkthu-wasi-shim':WASI},logLevel:'silent'});
  for(const input of Object.keys(r.metafile.inputs)){const file=path.resolve(ROOT,input),p=known.get(file);if(!p)throw Error('undeclared-native-bundle-input:'+file);const b=fs.readFileSync(file);if(b.length!==p.bytes||sha(b)!==p.sha256)throw Error('native-bundle-input-mismatch:'+file);}
  const bytes=r.outputFiles[0].contents;if(bytes.length>1048576)throw Error('native-asset-file-cap');fs.writeFileSync(path.join(folder,name),bytes,{flag:'wx'});return{bytes:bytes.length,sha256:sha(bytes),actualInputs:r.metafile.inputs};
 };
 const files={};files['native-host.js']=await buildOne('native-host.js','host-entry.mjs');files['native-worker.js']=await buildOne('native-worker.js','worker.mjs');
 const artifact=source.inherited_runtime_artifacts.find(x=>x.role==='module'),bytes=fs.readFileSync(artifact.path);if(bytes.length!==artifact.bytes||sha(bytes)!==artifact.sha256)throw Error('actual-native-module-artifact-mismatch');fs.writeFileSync(path.join(folder,'reactor.wasm'),bytes,{flag:'wx'});files['reactor.wasm']={bytes:bytes.length,sha256:sha(bytes)};
 const html='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\' \'wasm-unsafe-eval\'; worker-src \'self\'; connect-src \'self\'; img-src data:; frame-src \'none\'; object-src \'none\'; base-uri \'none\'; form-action \'none\'"><script src="/native-host.js" defer></script>';
 fs.writeFileSync(path.join(folder,'native-worker.html'),html,{flag:'wx'});files['native-worker.html']={bytes:Buffer.byteLength(html),sha256:sha(Buffer.from(html))};
 const manifest={scope:'Only exact selected local app assets; no images/source events/customer rows; target UNRUN',sourceFreezeSha256:sha(fs.readFileSync(path.join(HERE,'source-freeze.json'))),files};fs.writeFileSync(path.join(folder,'assets.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});return manifest;
}
module.exports={build};
if(require.main===module){const folder=process.argv[2];if(!folder||!path.resolve(folder).startsWith('/workspace/scratch/native-worker-vio-external/assets/'))throw Error('external-asset-output-only');build(folder).then(m=>process.stdout.write(JSON.stringify({status:'bundled-target-unrun',files:Object.fromEntries(Object.entries(m.files).map(([k,v])=>[k,{bytes:v.bytes,sha256:v.sha256}]))})+'\n')).catch(e=>{process.stderr.write(String(e)+'\n');process.exitCode=1;});}
