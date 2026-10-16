// MIT. Meaningful policy-only authored controls; no module, public rows or GT.
import fs from 'node:fs';import assert from 'node:assert/strict';import {test}from'node:test';import {stripTypeScriptTypes}from'node:module';
import {BASALT_OBSERVED_MODULE_SHA256,createBasaltProviderState}from'./provider.ts';
const canonical='/workspace/scratch/indoor-basalt-provider-eligibility/packages/shared/src/indoor/basalt-provider-state.test.ts';
const source=fs.readFileSync(canonical,'utf8'),prelude=source.slice(source.indexOf('const owner ='),source.indexOf('const create ='));
const {fixture,owner,declaration}=new Function('BASALT_OBSERVED_MODULE_SHA256',stripTypeScriptTypes(prelude)+'\nreturn{fixture,owner,declaration};')(BASALT_OBSERVED_MODULE_SHA256);
const policy='rolling-four-mature-sets-v1';declaration.lineagePolicy=policy;
const state=()=>createBasaltProviderState(owner,declaration);
const input=(i,ids=Array.from({length:12},(_,n)=>n))=>{const v=fixture(i,ids);v.diagnosticOutput.support_lifecycle_contract='strict-leaf-eligible-sticky-v1';return v;};
const range=(start,size=12)=>Array.from({length:size},(_,i)=>start+i);
test('requires explicit versioned policy declaration',()=>assert.throws(()=>createBasaltProviderState(owner,{...declaration,lineagePolicy:undefined}),/explicit-rolling/));
test('four mature sets are required; three alone cannot promote',()=>{const s=state();for(let i=0;i<3;i++)assert.equal(s.accept(input(i)).state,'waiting');assert.equal(s.accept(input(3)).candidate.consecutiveSupportedEmissions,3);});
test('healthy rolling overlap survives100emissions while all initial IDs leave',()=>{const s=state();for(let i=0;i<100;i++){const r=s.accept(input(i,range(i)));assert.equal(r.state,i<3?'waiting':'conditional');if(i>=3){assert.equal(r.candidate.continuousLandmarks,9);assert.equal(r.candidate.lineagePolicy,policy);}}});
test('pairwise overlap cannot bridge disjoint four-set intersection',()=>{const s=state();for(let i=0;i<20;i++){const r=s.accept(input(i,range(i*8,16)));assert.equal(r.state,'waiting');assert.equal(r.candidate,null);}});
test('alternating disjoint sets never qualify',()=>{const s=state();for(let i=0;i<20;i++)assert.equal(s.accept(input(i,range((i%2)*100))).state,'waiting');});
test('recycled numeric IDs with changing hosts never qualify',()=>{const s=state();for(let i=0;i<20;i++){const v=input(i);for(const k of ['graph_before','graph_after'])for(const key of v.diagnosticOutput.source_support_observer[k].observation_keys)key.host_source_ns=v.expectedTargetNs;assert.equal(s.accept(v).state,'waiting');}});
test('eligible window failure is sticky even if fresh good graph returns',()=>{const s=state();for(let i=0;i<4;i++)s.accept(input(i));assert.equal(s.accept(input(4,range(100))).state,'lost');assert.equal(s.accept(input(5)).state,'lost');});
test('startup lineage failure reseeds and requires all three fresh transitions',()=>{const s=state();s.accept(input(0));assert.equal(s.accept(input(1,range(100))).state,'waiting');for(let i=2;i<4;i++)assert.equal(s.accept(input(i,range(100))).state,'waiting');assert.equal(s.accept(input(4,range(100))).state,'conditional');});
test('source gap is fatal before any eligibility and cannot bridge',()=>{const s=state();s.accept(input(0));assert.equal(s.accept(input(6)).state,'lost');assert.equal(s.accept(input(7)).state,'lost');});
test('raw current/shared/bbox gates stay inclusive and deficient raw support clears startup chain',()=>{for(const key of ['support_count','persistent_ids','pixel_bbox_area_ratio']){const s=state();s.accept(input(0));s.accept(input(1));const v=input(2);if(key==='support_count'){v.diagnosticOutput.support_count=29;v.diagnosticOutput.persistent_ids=29;}else v.diagnosticOutput[key]=key==='persistent_ids'?29:.049999;assert.equal(s.accept(v).state,'waiting');for(let i=3;i<6;i++)assert.equal(s.accept(input(i)).state,'waiting');assert.equal(s.accept(input(6)).state,'conditional');}});
test('fatal source/clock/diagnostic and missing lifecycle contract remain fatal',()=>{for(const key of ['source_valid','source_clock','support_lost','support_lifecycle_contract']){const s=state(),v=input(0);if(key==='source_valid')v.diagnosticOutput[key]=false;else if(key==='support_lost')v.diagnosticOutput[key]=true;else v.diagnosticOutput[key]='wrong';assert.equal(s.accept(v).state,'lost');}});

test('raw support drop after eligibility remains sticky loss',()=>{const s=state();for(let i=0;i<4;i++)s.accept(input(i));const v=input(4);v.diagnosticOutput.persistent_ids=29;assert.equal(s.accept(v).state,'lost');assert.equal(s.accept(input(5)).state,'lost');});
