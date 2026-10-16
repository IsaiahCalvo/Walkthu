// MIT. External research assets only; no app/native mount or module execution.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const esbuild=require('/workspace/scratch/indoor-runtime/node_modules/esbuild');
const HERE=__dirname,plan=JSON.parse(fs.readFileSync(path.join(HERE,'plan.json'))),out=path.resolve(process.argv[2]||'');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
(async()=>{try{if(!process.argv[2]||!fs.existsSync(out)||fs.readdirSync(out).length)throw Error('fresh-empty-owned-output-required');
const inputs=new Set(),files={};let total=0;
function put(name,b,mime,cap){b=Buffer.from(b);if(b.length<1||b.length>cap||(total+=b.length)>16*1024**2)throw Error('asset-byte-cap');fs.writeFileSync(path.join(out,name),b,{flag:'wx'});files[name]={bytes:b.length,sha256:sha(b),mime};}
function bundle(file,platform,format){const r=esbuild.buildSync({absWorkingDir:HERE,entryPoints:[path.join(HERE,file)],bundle:true,write:false,metafile:true,platform,format,target:platform==='node'?'node22':'es2022',logLevel:'error'});for(const p of Object.keys(r.metafile.inputs))inputs.add(path.resolve(HERE,p));return r.outputFiles[0].contents;}
const host=path.join(HERE,'variant/experiments/basalt-frontend-pipeline/wasi/host.js');inputs.add(host);
put('native-worker.js',Buffer.concat([fs.readFileSync(host),Buffer.from('\nself.WalkthuBasaltFrontendHost=WalkthuBasaltFrontendHost;\n'),bundle('variant/experiments/basalt-generic-native-worker/native-worker-host/entry.mjs','browser','iife')]),'application/javascript',1048576);
put('authored-profile.mjs',bundle('fixture-entry.ts','node','esm'),'application/javascript',1048576);
for(const[name,p]of Object.entries(plan.artifacts)){const b=fs.readFileSync(p.path);if(b.length!==p.bytes||sha(b)!==p.sha256)throw Error('exact-actual-artifact:'+name);inputs.add(p.path);put(name,b,p.mime,p.bytes);}
const texts=[];for(const p of plan.licenses){const b=fs.readFileSync(p.path);if(b.length!==p.bytes||sha(b)!==p.sha256)throw Error('actual-license-text');inputs.add(p.path);texts.push(Buffer.from('\n===== '+p.label+' =====\n'),b);}put('LICENSES.txt',Buffer.concat(texts),'text/plain; charset=utf-8',2097152);
const result={planSha256:sha(fs.readFileSync(path.join(HERE,'plan.json'))),protocol:'high-detail-worker-assets/v1',status:'materialized-not-executed',files,totalAssetBytes:total,processing:JSON.parse(fs.readFileSync(path.join(HERE,'processing-source.json'))),inputs:[...inputs].sort().map(p=>({path:p,bytes:fs.statSync(p).size,sha256:sha(fs.readFileSync(p))})),nativeQualified:false,numericalParity:'failed',physicalAccuracy:null};fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:result.status,files:files,totalAssetBytes:total,manifestSha256:sha(fs.readFileSync(path.join(out,'manifest.json')))}));}finally{await esbuild.stop();}})().catch(e=>{console.error(e.stack);process.exitCode=1;});
