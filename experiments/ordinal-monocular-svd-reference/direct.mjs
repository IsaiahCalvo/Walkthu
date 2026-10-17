/** MIT. Exact old JSfeat invocation on the single saved authored A; no initializer import. */
import {readFileSync,writeFileSync,openSync,fsyncSync,closeSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const [planFile,expected,out]=process.argv.slice(2), sha=b=>createHash('sha256').update(b).digest('hex');
const planBytes=readFileSync(planFile);if(sha(planBytes)!==expected)throw Error('plan-drift');
const plan=JSON.parse(planBytes);
const input=readFileSync(plan.matrix.path);
if(input.length!==4082||sha(input)!==plan.matrix.sha256)throw Error('exact-same-A');
const {rows,cols,values}=JSON.parse(input);
if(rows!==38||cols!==9||values.length!==342||values.some(v=>!Number.isFinite(v)))throw Error('exact-authored-A-shape');
const source=readFileSync(plan.vendor.path);
if(sha(source)!==plan.vendor.sha256)throw Error('old-vendor-drift');
const {default:cv}=await import(pathToFileURL(plan.vendor.path).href);
const A=new cv.matrix_t(cols,rows,cv.F64_t|cv.C1_t),W=new cv.matrix_t(1,cols,cv.F64_t|cv.C1_t);
const U=new cv.matrix_t(rows,rows,cv.F64_t|cv.C1_t),V=new cv.matrix_t(cols,cols,cv.F64_t|cv.C1_t);
A.data.set(values);cv.linalg.svd_decompose(A,W,U,V,0);
const u=Array.from(U.data).slice(0,rows*rows),v=Array.from(V.data).slice(0,cols*cols),s=Array.from(W.data).slice(0,cols);
if([...u,...v,...s].some(x=>!Number.isFinite(x)))throw Error('nonfinite-old-factor');
function write(name,value){const b=Buffer.from(JSON.stringify(value)+'\n');writeFileSync(`${out}/${name}`,b,{flag:'wx'});const fd=openSync(`${out}/${name}`,'r');fsyncSync(fd);closeSync(fd);return{bytes:b.length,sha256:sha(b)};}
const factor=write('js-factors.json',{schema:'walkthu-original-JSfeat-full-SVD/v1',matrix_sha256:sha(input),rows,cols,u,v,s,V_is_columns_not_transpose:true,originalAdapterOrGateModified:false,numpyImported:false});
write('js-factor-seal.json',{...factor,matrix_sha256:sha(input),vendor_sha256:sha(source),numpyStageStarted:false});
console.log(JSON.stringify({status:'original-js-factors-sealed',rows,cols,factor_sha256:factor.sha256}));
