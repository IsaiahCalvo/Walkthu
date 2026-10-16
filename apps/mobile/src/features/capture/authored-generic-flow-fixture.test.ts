// SPDX-License-Identifier: MIT
import {expect,it} from 'vitest';
import {createAuthoredGenericFlowCase} from './authored-generic-flow-fixture.mjs';
const config='{}'; // Authored input contract only; no module or algorithm execution.
it.each([[160,120],[240,240]])('owns the unchanged authored %ix%i packets through the generic input adapter',(width,height)=>{
 const actual=createAuthoredGenericFlowCase(config,width,height);
 expect(actual.profile.resolution).toEqual([width,height]);
 expect(actual.first.sourceClock.value).toBe('1000000000133456789');expect(actual.second.sourceClock.value).toBe('1000000000143456789');
 expect(actual.profile.nativeQualified).toBe(false);expect(actual.profile.metricPose).toBe(null);
 actual.input.acceptImu(actual.batchA);const packet=actual.input.prepareFrame(actual.first) as {rawImuBatches:unknown[];sequence:number};expect(packet.rawImuBatches).toHaveLength(1);expect(packet.sequence).toBe(0);actual.input.close();
 expect(()=>actual.input.prepareFrame(actual.second)).toThrow('native-frame-one-flight');
});
