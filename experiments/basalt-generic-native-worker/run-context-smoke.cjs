// MIT. Compile only JS/TS glue for the actual owned WASM smoke; never a fake kernel.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process'),esbuild=require('esbuild');
const root=path.resolve(__dirname,'../..'),out=process.argv[2];if(!out||!path.isAbsolute(out)||fs.existsSync(out))throw Error('fresh-absolute-smoke-output');fs.mkdirSync(out);const bundle=path.join(out,'context-smoke.mjs');
const built=esbuild.buildSync({entryPoints:[path.join(__dirname,'context-smoke.mjs')],outfile:bundle,bundle:true,metafile:true,platform:'node',format:'esm',target:'node22',logLevel:'error',packages:'external'});
fs.writeFileSync(path.join(out,'bundle-inputs.json'),JSON.stringify({inputs:Object.keys(built.metafile.inputs).map(p=>{const f=path.resolve(root,p);return{path:f,bytes:fs.statSync(f).size,sha256:crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')};})},null,2)+'\n');
try{const p=cp.spawnSync(process.execPath,['--max-old-space-size=512',bundle,path.join(out,'actual'),root],{stdio:'inherit',timeout:60000,env:process.env});if(p.error)throw p.error;process.exitCode=p.status??1;}finally{esbuild.stop();}
