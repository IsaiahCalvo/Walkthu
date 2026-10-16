/* Original checked orchestration for the separately frozen angular component. */
'use strict';
const path=require('node:path');
const {checkedRun}=require('./checked-runner.cjs');
const external=process.argv[2];if(!external)throw Error('Supply external dynamic build prefix');
checkedRun({
 runsRoot:path.join(external,'checked-runs'),command:process.execPath,args:['{runDir}/dynamic-check-source.cjs','{runDir}'],timeoutMs:60000,
 inputs:[{name:'dynamic.wasm',file:path.join(external,'dynamic.wasm')},{name:'dynamic-native-results.json',file:path.join(external,'dynamic-native-results.json'),maxBytes:1048576},{name:'dynamic-check-source.cjs',file:path.join(__dirname,'dynamic-check.cjs'),maxBytes:1048576}],
 outputs:['dynamic-execution.json'],
 validate:(out,receipt)=>{
  const d=out['dynamic-execution.json'];
  const qualified=s=>s?.assertions===1185&&s?.cases===5&&['maxParityError','maxRotationError','maxOrthogonalityError','maxDeterminantError'].every(k=>Number.isFinite(s[k])&&s[k]>=0&&s[k]<1e-10)&&Number.isFinite(s.maxPvAnalyticError)&&s.maxPvAnalyticError>=0&&s.maxPvAnalyticError<2e-5;
  if(d.wasmSha256!==receipt.inputs['dynamic.wasm'].sha256||d.wasmBytes!==receipt.inputs['dynamic.wasm'].bytes||!qualified(d.node)||!qualified(d.browser?.result)||d.browser?.hostCalls!==0)throw Error('Unexpected dynamic evidence');
 }
}).then(receipt=>{console.log(JSON.stringify(receipt));process.exitCode=receipt.exitCode});
