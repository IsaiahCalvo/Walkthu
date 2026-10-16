import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE=dirname(fileURLToPath(import.meta.url));
const REPO=resolve(HERE,'../..');
const EXTERNAL='/workspace/scratch/motion-private-cadence-external';
const require=createRequire('/workspace/scratch/indoor-runtime/package.json');
const {buildSync,version}=require('esbuild');
const sha=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
const destination=resolve(EXTERNAL,'private-audit.cjs');
const publicDestination=resolve(EXTERNAL,'public-prefix.cjs');
if(existsSync(destination)||existsSync(publicDestination))throw new Error('one-shot-bundle-already-exists');
mkdirSync(EXTERNAL,{recursive:true});
const built=buildSync({absWorkingDir:REPO,entryPoints:{'private-audit':resolve(HERE,'private-audit.ts'),'public-prefix':resolve(HERE,'public-prefix.ts')},
  outdir:EXTERNAL,outExtension:{'.js':'.cjs'},
  bundle:true,platform:'node',format:'cjs',target:'es2022',sourcemap:false,minify:false,metafile:true,logLevel:'silent'});
const consumed={};
for(const name of Object.keys(built.metafile.inputs)){
  if(name.startsWith('../')||resolve(REPO,name).startsWith(REPO+'/')!==true)throw new Error('unexpected-compiler-source');
  consumed[name]=sha(resolve(REPO,name));
}
writeFileSync(resolve(HERE,'results/private-build.json'),JSON.stringify({status:'complete',passed:true,esbuild_version:version,
  exact_bundle_sha256:sha(destination),public_prefix_bundle_sha256:sha(publicDestination),consumed_sources_sha256:consumed,metafile:built.metafile,
  scope:'software-harness-build-only; no private or public sensor input'},null,2)+'\n');
console.log(JSON.stringify({status:'complete',built_source_files:Object.keys(consumed).length}));
