// SPDX-License-Identifier: MIT
// Metadata only. Timestamps from different realms are never subtracted.
export const PROGRESS='walkthu-high-detail-provided-flow-progress/v1';
export const RETIREMENT='walkthu-provided-public-flow-retirement/v1';
export function progressRecord(value){
 if(!value||value.protocol!==PROGRESS||!Number.isSafeInteger(value.rpc)||value.rpc<1||!Number.isSafeInteger(value.ordinal)||value.ordinal<0||value.ordinal>=32||typeof value.stage!=='string'||!/^[a-z0-9-]{1,80}$/.test(value.stage)||!['provided-public-flow-worker','provided-public-flow-webview'].includes(value.realm)||!Number.isFinite(value.monotonicMs)||value.monotonicMs<0||!Number.isFinite(value.timeOrigin))throw Error('original-flow-progress-contract');
 return{protocol:PROGRESS,rpc:value.rpc,ordinal:value.ordinal,stage:value.stage,realm:value.realm,monotonicMs:value.monotonicMs,timeOrigin:value.timeOrigin};
}
