// MIT. Authored serialization/causality controls; never an estimator substitute.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {tape} from './tape-case.mjs';
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function fixture(){
 const files={'calibration.json':'{}','config.json':'{}'};
 const rows=[{kind:'header',format:'walkthu-basalt-abi-tape-v1',files,fileSha256:Object.fromEntries(Object.entries(files).map(([k,v])=>[k,hash(Buffer.from(v))]))}];
 const call=input=>rows.push({kind:'call',ordinal:rows.length-1,input});
 call({action:'create',mode:'mono',qualification:'unqualified-source'});
 for(let i=0;i<601;i++){
  const base=9007199254740993n+BigInt(i)*100n;
  call({action:'imu',source_ns:(base+1n).toString()});
  call({action:'camera',source_ns:base.toString(),source_valid:true,observations:[[[0,1,2]]]});
  call({action:'pump'});
 }
 call({action:'finish'});
 rows.push({kind:'footer',status:'completed-offline-source-comparison',callCount:rows.length-1,internalHostDisposeIsNotWrapperCall:true});
 return {rows,files};
}
function check({rows,files}){const bytes=Buffer.from(rows.map(JSON.stringify).join('\n')+'\n');return tape(bytes,hash(bytes),files);}
test('all601 retain exact ns above JS safe integer and ID0',()=>{const f=fixture();const out=check(f);assert.equal(out.filter(r=>r.input.action==='camera').length,601);assert.equal(out[2].input.source_ns,'9007199254740993');assert.equal(out[2].input.observations[0][0][0],0);});
test('missing complete footer is refused',()=>{const f=fixture();f.rows.pop();assert.throws(()=>check(f),/complete-tape/);});
test('reordered call ordinal is refused',()=>{const f=fixture();f.rows[5].ordinal--;assert.throws(()=>check(f),/exact-call-order/);});
test('no camera without strictly later raw IMU',()=>{const f=fixture();f.rows[2].input.source_ns=f.rows[3].input.source_ns;assert.throws(()=>check(f),/exact-camera-availability/);});
test('raw source validity failure is not silently replayed as nominal',()=>{const f=fixture();f.rows[3].input.source_valid=false;assert.throws(()=>check(f),/exact-camera-availability/);});
test('context mismatch is refused independently of a valid tape digest',()=>{const f=fixture();f.files['config.json']='changed';assert.throws(()=>check(f),/tape-context-bytes/);});
test('extra or omitted queries cannot pass',()=>{const f=fixture();f.rows.splice(-5,3);f.rows.slice(1,-1).forEach((r,i)=>r.ordinal=i);f.rows.at(-1).callCount=f.rows.length-2;assert.throws(()=>check(f),/all601/);});
