/** MIT. Actual unchanged six-pointDLT+SE3 predictor; immutable sealed inputs, no truth. */
import{readFileSync,writeFileSync,openSync,fsyncSync,closeSync}from'node:fs';import{createHash}from'node:crypto';import{pathToFileURL}from'node:url';
const[file,expected,out]=process.argv.slice(2),sha=b=>createHash('sha256').update(b).digest('hex');
const raw=readFileSync(file);if(sha(raw)!==expected)throw Error('plan-drift');const p=JSON.parse(raw);
for(const x of p.ordinalSources)if(sha(readFileSync(x.path))!==x.sha256)throw Error('solver-source-drift');
const seal=JSON.parse(readFileSync(`${out}/input-seal.json`)),input=readFileSync(`${out}/inputs.json`);if(sha(input)!==seal.inputs.sha256||input.length!==seal.inputs.bytes)throw Error('sealed-input-drift');
const frozen=v=>{if(v&&typeof v==='object'){for(const x of Object.values(v))frozen(x);Object.freeze(v);}return v;};const data=frozen(JSON.parse(input));
const{solveFixedMapPnP,PNP_POLICY}=await import(pathToFileURL(`${p.solverRoot}/pnp.mjs`).href);if(PNP_POLICY.protocol!==p.expectedPortablePolicy)throw Error('sixpoint-algorithm-identity');
const cases=data.cases.map(c=>{try{return{id:c.id,inputPairs:c.pairs.length,result:solveFixedMapPnP(c.pairs,c.model,c.portableSeed)};}catch(e){return{id:c.id,inputPairs:c.pairs.length,result:{accepted:false,reason:'actual-geometry-exception',exception:e instanceof Error?e.message.slice(0,150):'unreadable-error',checks:{}},actualException:true};}});
const b=Buffer.from(JSON.stringify({schema:'walkthu-portable-sixpoint-pnp-results/v1',algorithm:PNP_POLICY.protocol,input_sha256:seal.inputs.sha256,truthFileOpened:false,cases},(_k,v)=>typeof v==='number'&&!Number.isFinite(v)?{nonfinite:String(v)}:v)+'\n');
writeFileSync(`${out}/portable-results.json`,b,{flag:'wx'});const fd=openSync(`${out}/portable-results.json`,'r');fsyncSync(fd);closeSync(fd);
writeFileSync(`${out}/portable-seal.json`,JSON.stringify({bytes:b.length,sha256:sha(b),input_sha256:seal.inputs.sha256,truthFileOpened:false})+'\n',{flag:'wx'});console.log(JSON.stringify({status:'sealed-sixpoint-predictions',cases:11}));
