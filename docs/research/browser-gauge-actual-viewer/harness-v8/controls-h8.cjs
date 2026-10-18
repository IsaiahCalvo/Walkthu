/* Two reviewed fixture/orchestration regressions; no application runtime. */
'use strict';
const assert=require('node:assert/strict');const {classifyPointVisibility,runIndependentCases}=require('./point-readiness.cjs');
(async()=>{
 const visible={point:{x:50,y:50},pageRect:{left:0,top:0,right:100,bottom:100,width:100,height:100},viewportRect:{left:0,top:0,right:100,bottom:100},windowRect:{left:0,top:0,right:100,bottom:100},sourceWidth:100,sourceHeight:100,activePageNumbers:['1'],expectedSheet:1,hitIsPicker:true};
 assert.equal(classifyPointVisibility(visible,true).ready,true);
 assert.equal(classifyPointVisibility({...visible,point:{x:50,y:-10},pageRect:{left:0,top:-100,right:100,bottom:0,width:100,height:100}},true).reason,'outside-actual-viewport');
 assert.equal(classifyPointVisibility({...visible,activePageNumbers:['2']},true).reason,'active-page-indicator-mismatch');assert.equal(classifyPointVisibility({...visible,hitIsPicker:false},true).ready,false);
 const ran=[];const failures=await runIndependentCases([{name:'held'},{name:'continuous'}],async spec=>{ran.push(spec.name);if(spec.name==='held')throw Error('authored-lifecycle-failure');});
 assert.deepEqual(ran,['held','continuous']);assert.equal(failures.length,1);assert.equal(failures[0].name,'held');assert(failures[0].error.includes('authored-lifecycle-failure'));
 console.log(JSON.stringify({passed:true,controls:['positive-page-size-does-not-prove-visible-target-or-correct-active-page-and-hit','first-case-failure-preserved-while-second-independent-case-runs'],authority:'authored harness classification/orchestration only; not real browser or numerical availability'}));
})().catch(error=>{console.error(error);process.exitCode=1;});
