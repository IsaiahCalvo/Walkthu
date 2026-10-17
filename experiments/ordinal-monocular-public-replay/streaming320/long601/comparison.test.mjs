/** MIT. Authored comparison boundary controls; no provided rows or geometry execution. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeHeldCohort} from './comparison.mjs';
function fixture(epoch,processing){
 const options={ownerEpoch:epoch+':owner',imageFrameId:epoch+':image',processingImplementationSha256:processing,pixelTransformId:'unchanged-transform'};
 const binding={epoch,options,modelKey:'unchanged-model'};
 const scope=JSON.stringify([epoch,options.ownerEpoch,options.imageFrameId,processing,options.pixelTransformId,binding.modelKey]);
 return {binding,row:{input:{epoch,processingImplementationSha256:processing,pointAbsent:true},providedSource:{processingSha256:processing},output:{scopeKey:scope,phase:'waiting'}}};
}
test('only independently held count processing and fresh owner labels compare equal',()=>{
 const a=fixture('old','a'.repeat(64)),b=fixture('new','b'.repeat(64));
 assert.equal(normalizeHeldCohort(a.row,a.binding),normalizeHeldCohort(b.row,b.binding));
});
test('foreign scope is refused and raw bytes are untouched',()=>{
 const a=fixture('old','a'.repeat(64));a.row.output.scopeKey=a.row.output.scopeKey.replace('unchanged-model','foreign-model');
 const raw=JSON.stringify(a.row);assert.throws(()=>normalizeHeldCohort(a.row,a.binding),/foreign-lineage/);assert.equal(JSON.stringify(a.row),raw);
});
test('foreign current or nested processing is refused',()=>{
 const a=fixture('old','a'.repeat(64));a.row.output.processingImplementationSha256='c'.repeat(64);
 assert.throws(()=>normalizeHeldCohort(a.row,a.binding),/foreign-processing/);
 a.row.input.processingImplementationSha256='b'.repeat(64);assert.throws(()=>normalizeHeldCohort(a.row,a.binding),/foreign-held-processing/);
});
test('unrelated record changes remain visible and normalization is immutable',()=>{
 const a=fixture('old','a'.repeat(64)),b=fixture('new','b'.repeat(64));b.row.output.phase='retired';
 const raw=JSON.stringify(a.row);assert.notEqual(normalizeHeldCohort(a.row,a.binding),normalizeHeldCohort(b.row,b.binding));assert.equal(JSON.stringify(a.row),raw);
});
