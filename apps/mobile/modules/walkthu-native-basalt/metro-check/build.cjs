// SPDX-License-Identifier: MIT
// Calls the installed actual Metro API. It does not evaluate the output or start Android.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root='/workspace/scratch/indoor-runtime',project=path.join(root,'apps/mobile');
async function main(){
 const output=path.resolve(process.argv[2]);
 if(!output.startsWith('/workspace/scratch/native-basalt-current-app-closure-external/'))throw Error('owned-output-required');
 const Metro=require('metro');
 const config=require(path.join(project,'metro.config.cjs'));
 const cryptoPackagePath=require.resolve('crypto-js/package.json');
 const cryptoPackage=JSON.parse(fs.readFileSync(cryptoPackagePath,'utf8'));
 const mobilePackage=JSON.parse(fs.readFileSync(path.join(project,'package.json'),'utf8'));
 if(cryptoPackage.version!=='4.2.0'||cryptoPackage.browser?.crypto!==false||mobilePackage.dependencies?.['crypto-js']!=='4.2.0')throw Error('actual-pinned-pure-js-crypto-package');
 const cryptoResolution=[];
 const originalResolver=config.resolver.resolveRequest;
 // Observe the production resolver result; do not replace its decision or map crypto ourselves.
 config.resolver.resolveRequest=(context,name,platform)=>{
  const result=originalResolver?originalResolver(context,name,platform):context.resolveRequest(context,name,platform);
  if(name==='crypto'&&context.originModulePath===path.join(path.dirname(cryptoPackagePath),'core.js')){
   if(cryptoResolution.length>=8)throw Error('bounded-crypto-resolution-observations');
   cryptoResolution.push({origin:context.originModulePath,moduleName:name,type:result.type});
  }
  return result;
 };
 // Cache/worker controls only. Production resolver, transforms and polyfills remain unchanged.
 config.watchFolders=[...config.watchFolders,__dirname];
 config.maxWorkers=1;config.cacheStores=[];
 config.fileMapCacheDirectory=path.join(output,'metro-file-map');
 let completed=0,total=0;
 const bundlePath=path.join(output,'native-selector.android.bundle');
 const result=await Metro.runBuild(config,{entry:path.join(__dirname,'entry.ts'),platform:'android',dev:false,minify:false,
  sourceMap:false,bundleOut:bundlePath,unstable_transformProfile:'hermes-stable',
  onProgress(done,count){if(!Number.isSafeInteger(done)||!Number.isSafeInteger(count)||done<0||count<done)throw Error('metro-progress-invalid');completed=done;total=count;}});
 const bytes=fs.readFileSync(bundlePath);
 if(bytes.length===0||bytes.length>16*1024*1024||typeof result.code!=='string'||Buffer.byteLength(result.code)!==bytes.length)throw Error('actual-metro-output-bound');
 const text=bytes.toString('utf8');
 const guards=['walkthu-native-basalt-owned-port/v2','Native camera processing','native-port-result-observed-late','WalkthuNativeBasaltWitnessV2','walkthu-native-jni-batch/v2','android-native-basalt-witness-conditional','native-v2-current-registered-observer','SHA256'];
 if(guards.some(value=>!text.includes(value)))throw Error('actual-native-selector-port-code-missing');
 if(cryptoResolution.length===0||cryptoResolution.some(x=>x.type!=='empty'))throw Error('actual-metro-crypto-browser-false-not-observed');
 const summary={cryptoResolution,cryptoPackage:{version:cryptoPackage.version,browserCrypto:cryptoPackage.browser.crypto},schema:'native-basalt-metro-bundle/v1',status:'passed',bundle:{bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')},
  completed,total,productionProjectRoot:project,entry:__filename.replace(/build.cjs$/,'entry.ts'),watch:false,maxWorkers:1,sharedCacheWrites:false,resolverObservation:'delegates-unchanged-production-resolution; only records actual CryptoJS core Node-crypto result',
  runtimeEvaluated:false,nativeServiceStarted:false,elfLoaded:false,androidQualified:false,packagedNativeRuntimeManifest:'absent-unavailable'};
 fs.writeFileSync(path.join(output,'metro-summary.json'),JSON.stringify(summary,null,2)+'\n');console.log(JSON.stringify(summary));
}
main().catch(error=>{console.error(error.stack||String(error));process.exitCode=1;});
