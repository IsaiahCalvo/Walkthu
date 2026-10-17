import { test } from 'node:test';
import assert from 'node:assert/strict';
import { svd, nullVector, validateThinSVD } from './linalg.mjs';
const tall = rank => Array.from({length:40*9},(_,i) => {
  const r=Math.floor(i/9),c=i%9;return r===c && c<rank ? 9-c : 0;
});
test('tall rank8 retains the actual right nullspace and checks every thin-U column',()=>{
  const A=tall(8),f=svd(A,40,9),kernel=nullVector(Array.from({length:40},(_,i)=>A.slice(i*9,i*9+9)),9);
  assert.equal(f.u.length,40*9);assert.equal(f.uRows,40);assert.equal(f.uCols,9);
  assert.equal(f.unusedTallLeftComplementQualified,false);assert.ok(Math.abs(kernel[8])>.999999);
  for(let i=0;i<8;i++) assert.ok(Math.abs(kernel[i])<1e-6);
});
test('known tall rank9 reconstructs without returning the unused left complement',()=>{
  const f=svd(tall(9),40,9);assert.equal(f.u.length,360);assert.equal(f.v.length,81);
  assert.deepEqual(f.s,[9,8,7,6,5,4,3,2,1]);
});
test('all full-V columns including the actual right nullspace remain guarded',()=>{
  const A=tall(8),f=svd(A,40,9),v=[...f.v];for(let i=0;i<9;i++) v[i*9+8]*=2;
  assert.throws(()=>validateThinSVD(A,40,9,{...f,v}),/svd-nonorthogonal/);
});
test('orthogonal factors with wrong singular values fail full reconstruction',()=>{
  const A=tall(9),f=svd(A,40,9),s=[...f.s];s[0]*=1.1;
  assert.throws(()=>validateThinSVD(A,40,9,{...f,s}),/svd-reconstruction/);
});
test('square U is still fully guarded at the unchanged orthogonality tolerance',()=>{
  const A=[3,0,0,0,2,0,0,0,1],f=svd(A,3,3),u=[...f.u];u[0]*=2;
  assert.throws(()=>validateThinSVD(A,3,3,{...f,u}),/svd-nonorthogonal/);
});
