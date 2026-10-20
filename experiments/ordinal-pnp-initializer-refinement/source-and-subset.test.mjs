// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {solveFixedMapPnP,PNP_POLICY} from './pnp.mjs';
import {CONFIG,geometryPairs} from '../ordinal-monocular-tracking-v2/fixtures.mjs';
test('exact inverse permits only declared import rewrites and initial ratio removal',()=>{
 const derivation=JSON.parse(readFileSync(new URL('./derivation.json',import.meta.url)));
 for(const entry of derivation){let body=readFileSync(new URL('../../'+entry.candidate,import.meta.url),'utf8');for(const [before,after] of [...entry.replacements].reverse()){assert.equal(body.split(after).length,2);body=body.replace(after,before);}const original=readFileSync(new URL('../../'+entry.original,import.meta.url),'utf8');assert.equal(body,original);assert.equal(createHash('sha256').update(original).digest('hex'),entry.originalSha256);}
});
test('a below-ratio initial subset cannot authorize when final original full cohort fails',()=>{
 const pairs=geometryPairs(),outliers=24;
 const mixed=pairs.map((p,i)=>({...p,image:i<outliers?pairs[(i+5)%outliers].image:p.image}));
 const r=solveFixedMapPnP(mixed,CONFIG.model,7);
 assert.ok(r.checks.initialInliers>=24);assert.ok(r.checks.initialInliers/pairs.length<PNP_POLICY.minInlierRatio);
 assert.equal(r.checks.refinement.converged,true);assert.equal(r.checks.allCohortScored,pairs.length);
 assert.ok(r.checks.inliers>=24 && r.checks.inliers/pairs.length<PNP_POLICY.minInlierRatio);
 assert.equal(r.accepted,false);assert.equal(r.reason,'pnp-current-support');assert.equal(r.currentFromAnchor,undefined);
});
