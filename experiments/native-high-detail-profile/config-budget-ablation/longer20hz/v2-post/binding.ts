// SPDX-License-Identifier: MIT
// Exact independent preframe metadata, never creation inferred from diagnostic rows.
import assert from'node:assert/strict';import{currentContext}from'./strict-admission';
import type{PublicContext}from'./snapshot/experiments/basalt-accepted-budget-policy/v2/usability';
export const POLICIES=['originalStrict','originalStrictAndSurviving','acceptedBudgetV1AndSurviving','acceptedBudgetV2AndSurviving']as const;
export const CASES=[['source20Hz-empty','empty',1],['source20Hz-frozen','frozen',2],['source20Hz-prefix101','prefix101',101],['source20Hz-prefix201','prefix201',201],['source20Hz-nominal601','nominal',601]]as const;
export function validateCase(spec:any){const fixed=CASES.find(x=>x[0]===spec.name);assert(fixed&&spec.kind===fixed[1]&&spec.expected===fixed[2]&&spec.rate==='source20Hz'&&spec.step===1,'exact-fixed-world-count-and-source-selector');return spec;}
export function contextFromCreated(spec:any,witness:any,summary:any,source:any,manifest:any):PublicContext{
 validateCase(spec);assert(witness.creationFromSummaryBeforeFirstFrameNotDiagnostic===true);const original=summary.cases.find((c:any)=>c.name===spec.name),sealed=witness.cases[spec.name];assert(original&&sealed);assert.deepEqual(sealed.actualGenericAdmission,original.actualGenericAdmission,'independent-own-case-creation');assert(original.status==='passed'&&original.completed===spec.expected&&original.acknowledged===spec.expected,'all-runtime-denominators-before-analysis');assert.deepEqual(sealed.completed,original.completed);assert.deepEqual(sealed.acknowledged,original.acknowledged);
 const profile=manifest.profiles.source20Hz;assert(profile.resolution?.join()==='480,480'&&profile.cameraModel==='ds');assert.equal(JSON.parse(profile.files['config.json']).value0['config.vio_max_iterations'],15);assert.equal(source.processing.source20Hz.id,profile.processingIdentity);assert.equal(source.processing.source20Hz.sha256,profile.processingSha256);
 const expected={rate:'source20Hz',step:1,scope:{source_clock:'TUMVI-author-common-nanoseconds',clock_epoch:'room1-author-export-1',frame_epoch:'high-detail-public-source20Hz-world-v1'},filesSha256:source.derivedFilesSha256,processing:source.processing.source20Hz,moduleSha:source.artifacts['backend.wasm'].sha256,hostSha:source.artifacts['backend-host.js'].sha256};
 return currentContext(sealed.actualGenericAdmission,expected);
}
export function noReentry(samples:readonly any[]){let had=false,lost=false;for(const s of samples){if(s.candidate){assert(!lost,'no-same-world-reentry');had=true;}else if(had)lost=true;}}
