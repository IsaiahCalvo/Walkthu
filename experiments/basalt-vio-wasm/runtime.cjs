// Original MIT WASI host. Exception ABI paths fail closed and never emulate numerical work.
const fs=require('node:fs');const path=require('node:path');const {WASI}=require('node:wasi');
(async()=>{
 const [binary,directory,...args]=process.argv.slice(2);
 if(!binary||!directory)throw Error('module and isolated case directory required');
 const root=path.resolve(directory),bytes=fs.readFileSync(binary);
 if(bytes.length>64*1024*1024)throw Error('module-size-cap');
 const allowed=new Set(fs.readFileSync(path.join(__dirname,'exception-imports.txt'),'utf8').trim().split(/\s+/));
 const module=await WebAssembly.compile(bytes);
 const wasi=new WASI({version:'preview1',args:['basalt-vio-wasm',...args],env:{},preopens:{'/run':root},returnOnExit:true});
 const imports={wasi_snapshot_preview1:wasi.wasiImport,env:{}};
 for(const entry of WebAssembly.Module.imports(module)){
  if(entry.module==='wasi_snapshot_preview1'&&entry.kind==='function'&&typeof wasi.wasiImport[entry.name]==='function')continue;
  if(entry.module!=='env'||entry.kind!=='function'||!allowed.has(entry.name))throw Error(`unsupported-import:${entry.module}:${entry.name}:${entry.kind}`);
  imports.env[entry.name]=()=>{throw Error(`unsupported-cxx-exception-path:${entry.name}`);};
 }
 const instance=await WebAssembly.instantiate(module,imports);
 const result=wasi.start(instance);if(result!==0)throw Error(`wasi-exit:${result}`);
})().catch(error=>{console.error(String(error.stack||error));process.exitCode=1;});
