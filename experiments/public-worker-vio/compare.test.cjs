// Authored UNRUN metadata-only comparisons, no native/public input.
const test=require('node:test'),assert=require('node:assert/strict'),{compareRows,compareInputs,INPUT,OUTPUT}=require('./compare.cjs');
const row=i=>({...Object.fromEntries(INPUT.map(k=>[k,k==='source_camera_index'?i:k])),output:Object.fromEntries(OUTPUT.map(k=>[k,k]))});
test('fixed exact prefix compares20 with no wallclock equality or fitted origin',()=>{const full=Array.from({length:40},(_,i)=>row(i)),prefix=structuredClone(full.slice(0,20));full[0].output.receipt_steady_ns='1';prefix[0].output.receipt_steady_ns='2';assert.equal(compareRows(full,prefix).passed,true);prefix[10].output.position=[0,0,1];assert.equal(compareRows(full,prefix).passed,false)});
test('all20 missing denominators and partial-output mismatch remain explicit',()=>{const v=compareRows([],[]);assert.equal(v.expected,20);assert.equal(v.mismatches.length,20);assert.equal(v.passed,false);assert.equal(compareInputs([],[]).passed,false)});

test('same-count changed source IMU vector fails actual normalized-source input comparison',()=>{
 const {sourceRecordsDigest}=require('./stream.cjs');
 const records=[{ordinal:0,signal:'acceleration',sourceFrameId:null,sourceClock:{id:'raw',epoch:'e',value:'9007199254740993',unit:'ns',semantics:'acquisition',mappedSessionMs:null,mappingErrorMs:null},receiptClock:{id:'producer-host-receipt',epoch:'e',value:null,unit:'ms',semantics:'receipt-only',mappedSessionMs:null,mappingErrorMs:null},vector:[1,2,9.81],unit:'m/s2',gravityIncluded:true,nativeBuildId:null}];
 const full=Array.from({length:40},(_,i)=>({index:i,source_ns:String(i),available_source_ns:String(i+1),source_image_sha256:'a',transformed_pixels_sha256:'b',records:records.length,source_imu_records_sha256:sourceRecordsDigest(records)}));
 const prefix=structuredClone(full.slice(0,20));assert.equal(compareInputs(full,prefix).passed,true);
 const changed=structuredClone(records);changed[0].vector[0]=1.25;
 prefix[7].source_imu_records_sha256=sourceRecordsDigest(changed);
 assert.equal(prefix[7].records,full[7].records);assert.equal(compareInputs(full,prefix).passed,false);
 for(const mutate of[r=>r[0].ordinal++,r=>r[0].sourceClock.value='9007199254740994',r=>r[0].unit='g']){const other=structuredClone(records);mutate(other);assert.notEqual(sourceRecordsDigest(other),sourceRecordsDigest(records))}
});
