/** MIT. Same exact authored map and observations for both predictors; no solver imported. */
import {readFileSync,writeFileSync,openSync,fsyncSync,closeSync} from 'node:fs';
import {createHash} from 'node:crypto';import {pathToFileURL} from 'node:url';
const [file,expected,out]=process.argv.slice(2),sha=b=>createHash('sha256').update(b).digest('hex');
const body=readFileSync(file);if(sha(body)!==expected)throw Error('plan-drift');const plan=JSON.parse(body);
for(const p of plan.ordinalSources)if(sha(readFileSync(p.path))!==p.sha256)throw Error('fixture-source-drift');
const {CONFIG,view,geometryPairs,BASELINE_NORM}=await import(pathToFileURL(`${plan.solverRoot}/fixtures.mjs`).href);
const clone=v=>JSON.parse(JSON.stringify(v)),cases=[],truth=[];
function add(id,step,options,transform,seed,requiredPortable,analytic=true){
 const pairs=clone(geometryPairs(step,options));transform?.(pairs);const pose=view(step,options).currentFromAnchor;
 cases.push({id,model:clone(CONFIG.model),pairs,portableSeed:seed});
 truth.push({id,requiredPortable,analytic,pose:analytic?pose:null,unit:'same-authored-unit-baseline-gauge-not-metres'});
}
add('current-step2-clean',2,{},null,1,true);
add('current-step5-clean',5,{},null,1,true);
add('existing-map-static-step0',0,{},null,1,true);
add('existing-map-rotate-in-place',2,{rotateInPlace:true},null,1,true);
add('current-step2-exact12-mismatches',2,{},p=>{const old=clone(p);p.forEach((v,i)=>{if(i<12)v.image=[...old[(i+5)%12].image];});},7,true);
add('current-step2-fixed015px-noise',2,{},p=>p.forEach((v,i)=>{v.image=[v.image[0]+.15*((i*37%7)-3)/3,v.image[1]+.15*((i*19%7)-3)/3];}),1,null);
add('planar-world-original-test',2,{},p=>p.forEach(v=>{v.world=[v.world[0],v.world[1],6];}),1,false,false);
add('collinear-world-original-test',2,{},p=>p.forEach((v,i)=>{v.world=[i*.1,0,6];}),1,false,false);
add('collapsed-image-original-test',2,{},p=>p.forEach(v=>{v.image=[320,240];}),1,false,false);
add('unrelated-all60-original-test',2,{},p=>p.forEach((v,i)=>{v.image=[40+i*137%560,30+i*199%410];}),1,false,false);
add('behind-camera-original-test',2,{},p=>p.forEach(v=>{const X=v.world.map(x=>x*BASELINE_NORM),z=X[2]-20;v.image=[400*X[0]/z+320,410*X[1]/z+240];}),1,false,false);
// Corrupted-map/behind-camera fixtures retain their source abstention authority,
// never the unrelated view(step2) analytic pose. No fake pose error is computed.
function write(name,value){const b=Buffer.from(JSON.stringify(value)+'\n');writeFileSync(`${out}/${name}`,b,{flag:'wx'});const fd=openSync(`${out}/${name}`,'r');fsyncSync(fd);closeSync(fd);return{bytes:b.length,sha256:sha(b)};}
if(cases.length!==11||cases.some(c=>c.pairs.length!==60))throw Error('fixed11x60-denominator');
const inputs=write('inputs.json',{schema:'walkthu-sealed-authored-fixed-map-pnp-pairs/v1',cases});
const authoredTruth=write('authored-truth.json',{schema:'walkthu-authored-fixed-map-camera-truth/v1',convention:'X_current=R*X_anchor+t',cases:truth});
write('input-seal.json',{schema:'walkthu-fixed-map-pnp-input-seal/v1',inputs,authoredTruth,comparisonPlanSha256:expected,portableAlgorithmExpected:plan.expectedPortablePolicy,cases:11,pairs:660,bothPredictorsImported:false,allOutliersRetained:true});
console.log(JSON.stringify({status:'sealed-fixed-map-inputs',cases:11,pairs:660,input_sha256:inputs.sha256}));
