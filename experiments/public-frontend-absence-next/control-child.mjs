// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const observer=await import(pathToFileURL(process.env.WALKTHU_CONTROL_OBSERVER));
const quality={seeded:0,previous:8,forwardAccepted:2,retained:2,retainedRatio:.25};
observer.observeFrontend('nominal',0,{readAttempt:0,state:'unknown',reason:'authored-absence',quality});
assert.throws(()=>observer.observeAdapter({inputReadAttempt:0,state:'unknown',reason:'source-unknown',inputState:'unknown',inputReason:'authored-absence',quality,observations:[],retiredFeatureIds:[],continuityResetReasons:[]}),error=>error.code==='EFBIG');
assert.throws(()=>observer.finishObserver(0),/diagnostic-owner-failed/);
console.log('actual-kernel-EFBIG-and-sticky-failure');
