import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
import {normalizeSegmentedJSON} from './compare.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
test('public manager only changes three imports and original905 canonical bodies remain byte-exact',()=>{
 const d=JSON.parse(readFileSync(new URL('./public-derivation.json',import.meta.url)));let source=readFileSync(new URL('./public-manager.mjs',import.meta.url),'utf8');
 assert.equal(sha(source),d.manager_derived_sha256);
 for(const e of [...d.manager_import_edits].reverse())source=source.replace(e.after,e.before);
 assert.equal(sha(source),d.manager_original_sha256);assert.equal(source,readFileSync(new URL('./manager.mjs',import.meta.url),'utf8'));
 for(const e of d.canonical_actual905_closure){const raw=readFileSync(new URL('./'+e.path,import.meta.url));assert.equal(raw.length,e.bytes);assert.equal(sha(raw),e.sha256);assert.equal(sha(readFileSync(e.original_path)),e.sha256);}
 assert.equal(d.numeric_geometry_or_default_changed,false);
});
test('fresh-prefix normalization admits only original or explicitly numbered map owners in held source/model scope',()=>{
 function binding(epoch){return {epoch,modelKey:'held-model',options:{ownerEpoch:epoch+':owner',imageFrameId:epoch+':image',processingImplementationSha256:'a'.repeat(64),pixelTransformId:'pixel'}};}
 const a=binding('nominal-source'),b=binding('prefix-source');
 function value(x,suffix){return {gaugeId:x.options.ownerEpoch+suffix+':unregistered-camera-gauge',scopeKey:JSON.stringify([x.epoch,x.options.ownerEpoch+suffix,x.options.imageFrameId,x.options.processingImplementationSha256,x.options.pixelTransformId,x.modelKey])};}
 for(const suffix of ['',':mapsegment:1',':mapsegment:600'])assert.equal(normalizeSegmentedJSON(value(a,suffix),a),normalizeSegmentedJSON(value(b,suffix),b));
 for(const suffix of [':mapsegment:0',':mapsegment:601',':mapsegment:01',':foreign'])assert.throws(()=>normalizeSegmentedJSON(value(a,suffix),a));
 const bad=value(a,'');bad.scopeKey=JSON.stringify(['foreign',a.options.ownerEpoch,a.options.imageFrameId,a.options.processingImplementationSha256,a.options.pixelTransformId,a.modelKey]);
 assert.throws(()=>normalizeSegmentedJSON(bad,a));
});
