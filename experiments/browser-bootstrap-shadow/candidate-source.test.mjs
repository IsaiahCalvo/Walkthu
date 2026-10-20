// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
test('candidate has an exact inverse to baseline except prospective imports, policy labels and selector', () => {
  let candidate = readFileSync(new URL('./candidate-bootstrap.mjs', import.meta.url), 'utf8');
  const prefix = '../../apps/web/src/components/viewer/indoor-tracking/browser-gauge/kernel/';
  for (const [a, b] of [[prefix + 'ordinal-monocular-streaming-bootstrap/resource-policy.mjs', './resource-policy.mjs'],
    [prefix + 'ordinal-monocular-streaming-bootstrap/frame-owner.mjs', './frame-owner.mjs'],
    [prefix + 'ordinal-monocular-vo-v2/initializer.mjs', '../ordinal-monocular-vo-v2/initializer.mjs'],
    ['walkthu-ordinal-streaming-bootstrap-policy/oldest-middle-v1', 'walkthu-ordinal-streaming-bootstrap-policy/v1'],
    ['alternating-oldest-middle-eligible-by-solver-attempt-parity/v1', 'oldest-in-window-with-minimum-common-actual-current-IDs']]) {
    assert.equal(candidate.split(a).length, 2); candidate = candidate.replace(a, b);
  }
  const prescribed = `        const eligible=[];
        if(current.features.length>=TWO_VIEW_POLICY.minMatches)for(const anchor of window) {
          const common=anchor.features.filter(p=>byId.has(p.id)).map(p=>({id:p.id,a:p.point,b:byId.get(p.id)}));
          if(common.length>=TWO_VIEW_POLICY.minMatches)eligible.push({anchor,pairs:common});
        }
        if(eligible.length){const choice=solverCalls%2===0?0:Math.floor(eligible.length/2);({anchor:selected,pairs}=eligible[choice]);}`;
  const original = `        if(current.features.length>=TWO_VIEW_POLICY.minMatches)for(const anchor of window) {
          const common=anchor.features.filter(p=>byId.has(p.id)).map(p=>({id:p.id,a:p.point,b:byId.get(p.id)}));
          if(common.length>=TWO_VIEW_POLICY.minMatches){selected=anchor;pairs=common;break;}
        }`;
  assert.equal(candidate.split(prescribed).length, 2); candidate = candidate.replace(prescribed, original);
  assert.equal(candidate, readFileSync(new URL('../../apps/web/src/components/viewer/indoor-tracking/browser-gauge/kernel/ordinal-monocular-streaming-bootstrap/bootstrap.mjs', import.meta.url), 'utf8'));
});
