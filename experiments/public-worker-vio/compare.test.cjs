// Authored UNRUN metadata-only comparisons, no native/public input.
const test=require('node:test'),assert=require('node:assert/strict'),{compareRows,compareInputs,INPUT,OUTPUT}=require('./compare.cjs');
const row=i=>({...Object.fromEntries(INPUT.map(k=>[k,k==='source_camera_index'?i:k])),output:Object.fromEntries(OUTPUT.map(k=>[k,k]))});
test('fixed exact prefix compares20 with no wallclock equality or fitted origin',()=>{const full=Array.from({length:40},(_,i)=>row(i)),prefix=structuredClone(full.slice(0,20));full[0].output.receipt_steady_ns='1';prefix[0].output.receipt_steady_ns='2';assert.equal(compareRows(full,prefix).passed,true);prefix[10].output.position=[0,0,1];assert.equal(compareRows(full,prefix).passed,false)});
test('all20 missing denominators and partial-output mismatch remain explicit',()=>{const v=compareRows([],[]);assert.equal(v.expected,20);assert.equal(v.mismatches.length,20);assert.equal(v.passed,false);assert.equal(compareInputs([],[]).passed,false)});
