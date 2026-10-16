// Original MIT. Bundles selected JS and existing WASM; never compiles native code or executes a target.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const HERE=__dirname,ROOT=path.resolve(HERE,'../..'),esbuild=require('/workspace/Walkthu/node_modules/esbuild');
const WASI='/workspace/scratch/basalt-vio-browser-external/source/src/index.ts',sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const MIMES={'native-worker.html':'text/html; charset=utf-8','native-host.js':'application/javascript','native-worker.js':'application/javascript','reactor.wasm':'application/wasm','config.json':'application/json','THIRD-PARTY-NOTICES.txt':'text/plain; charset=utf-8','LICENSES.txt':'text/plain; charset=utf-8'};
async function build(folder){
 if(fs.existsSync(folder))throw Error('fresh-native-asset-output-required');fs.mkdirSync(folder,{recursive:true});
 const source=JSON.parse(fs.readFileSync(path.join(HERE,'source-freeze.json'))),known=new Map([...source.control_inputs,...source.runtime_source_declarations,...(source.additional_runtime_inputs??[])].map(p=>[path.resolve(p.path),p]));
 const check=file=>{const p=known.get(path.resolve(file));if(!p)throw Error('undeclared-native-bundle-input:'+file);const b=fs.readFileSync(file);if(b.length!==p.bytes||sha(b)!==p.sha256)throw Error('native-bundle-input-mismatch:'+file);return b;};
 const assets=path.join(folder,'apk-assets','walkthu-vio-assets');fs.mkdirSync(assets,{recursive:true});const files={},inputs={};let total=0;
 const put=(name,b,cap)=>{if(!b.length||b.length>cap||total+b.length>16777216)throw Error('native-asset-byte-cap');total+=b.length;fs.writeFileSync(path.join(assets,name),b,{flag:'wx'});files[name]={bytes:b.length,sha256:sha(b),mime:MIMES[name]};};
 const buildOne=async(name,entry)=>{const r=await esbuild.build({absWorkingDir:ROOT,entryPoints:[path.join(HERE,entry)],bundle:true,write:false,metafile:true,format:'iife',platform:'browser',target:['es2022'],alias:{'walkthu-wasi-shim':WASI,'walkthu-basalt-provider-state':source.provider_source_binding},logLevel:'silent'});for(const input of Object.keys(r.metafile.inputs))check(path.resolve(ROOT,input));inputs[name]=r.metafile.inputs;put(name,r.outputFiles[0].contents,1048576);};
 await buildOne('native-host.js','host-entry.mjs');await buildOne('native-worker.js','worker.mjs');
 for(const [role,name,cap]of[['module','reactor.wasm',4657484],['config','config.json',2403]]){const p=source.inherited_runtime_artifacts.find(x=>x.role===role),b=fs.readFileSync(p.path);if(b.length!==p.bytes||sha(b)!==p.sha256)throw Error('actual-native-artifact-mismatch');put(name,b,cap);}
 const html=Buffer.from('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\' \'wasm-unsafe-eval\'; worker-src \'self\'; connect-src \'self\'; img-src data:; frame-src \'none\'; object-src \'none\'; base-uri \'none\'; form-action \'none\'"><script src="/native-host.js" defer></script>');put('native-worker.html',html,16384);
 put('THIRD-PARTY-NOTICES.txt',check(path.join(HERE,'THIRD-PARTY-NOTICES.txt')),262144);
 const licenses=JSON.parse(check(path.join(HERE,'license-inputs.json'))),texts=[];
 for(const p of licenses.files){const bytes=check(p.path);let body=bytes.toString('utf8');if(p.notice_prefix_end){const at=body.indexOf(p.notice_prefix_end);if(at<0)throw Error('license-notice-delimiter');body=body.slice(0,at);}texts.push('\n===== '+p.name+' =====\nSource: '+p.source+'\nSHA256(selected source bytes): '+p.sha256+'\n'+body+'\n');}
 put('LICENSES.txt',Buffer.from(texts.join('')),2097152);
 const manifest=Buffer.from(JSON.stringify({protocol:'walkthu-vio-assets/v1',files},null,2)+'\n');if(manifest.length>65536)throw Error('manifest-cap');fs.writeFileSync(path.join(assets,'manifest.json'),manifest,{flag:'wx'});
 const receipt={status:'bundled-target-unrun',apkAssetsDir:path.join(folder,'apk-assets'),manifestSha256:sha(manifest),sourceFreezeSha256:sha(fs.readFileSync(path.join(HERE,'source-freeze.json'))),files,totalAssetBytes:total,actualBundleInputs:inputs};fs.writeFileSync(path.join(folder,'build.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});return receipt;
}
module.exports={build};
if(require.main===module){const folder=process.argv[2];if(!folder||!path.resolve(folder).startsWith('/workspace/scratch/native-worker-vio-external/assets/'))throw Error('external-asset-output-only');build(folder).then(m=>process.stdout.write(JSON.stringify(m)+'\n')).catch(e=>{process.stderr.write(String(e)+'\n');process.exitCode=1;});}
