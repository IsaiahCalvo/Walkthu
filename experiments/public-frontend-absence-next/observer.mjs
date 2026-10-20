// SPDX-License-Identifier: MIT
// Diagnostic-only safe counts. Never changes or supplies a frontend/adapter result.
import {openSync,writeSync,fsyncSync} from 'node:fs';
const path=process.env.WALKTHU_PUBLIC_FRONTEND_DIAGNOSTICS;
if(typeof path!=='string'||!path.startsWith('/'))throw Error('fresh-external-diagnostic-path-required');
const fd=openSync(path,'wx');let pending=null,bytes=0,records=0;
const quality=q=>q===null?null:Object.fromEntries(['seeded','previous','forwardAccepted','retained','retainedRatio'].map(k=>[k,q[k]]));
export function observeFrontend(caseName,readIndex,result){
 if(pending!==null||!['nominal','prefix','empty','frozen'].includes(caseName)||!Number.isSafeInteger(readIndex)||result.readAttempt!==readIndex)throw Error('diagnostic-current-frontend-join');
 pending={case:caseName,readIndex,frontend:{state:result.state,reason:result.reason,quality:quality(result.quality)}};
}
export function observeAdapter(result){
 if(pending===null||result.inputReadAttempt!==pending.readIndex)throw Error('diagnostic-current-adapter-join');
 const row={...pending,adapter:{state:result.state,reason:result.reason,inputState:result.inputState,inputReason:result.inputReason,
  quality:quality(result.quality),observationCount:result.observations.length,retiredCount:result.retiredFeatureIds.length,
  continuityResetReasons:[...result.continuityResetReasons]}};
 const body=Buffer.from(JSON.stringify(row)+'\n');bytes+=body.length;records++;
 if(body.length>2048||bytes>1024*1024||records>905)throw Error('diagnostic-record-bound');
 for(let at=0;at<body.length;){const written=writeSync(fd,body,at,body.length-at);if(written<=0)throw Error('diagnostic-write-progress');at+=written;}
 fsyncSync(fd);pending=null;
}
