// SPDX-License-Identifier: MIT
import { describe, expect, it, vi } from "vitest";
import { IndoorCaptureController, type IndoorCaptureProcessor } from "./indoor-capture-controller";
import { captureProcessingFeatureCap } from "./capture-processing-cap";
import { originalFlowNativeRawFixture } from "./original-flow-native-fixtures";
async function process(count:number,declared=false) {
  const ack=vi.fn(async()=>true), reset=vi.fn();
  const processor:IndoorCaptureProcessor={processingCapabilities:declared?{protocol:"walkthu-original-flow-native-runtime/v1",maxFeatureCount:512}:undefined,
    processFrame:async()=>({state:"observed",featureCount:count,reason:"authored-count-contract"}),reset};
  const capture=new IndoorCaptureController({available:true,requestPermission:async()=>({granted:true}),processor});capture.setMounted(true);await capture.start();
  const generation=capture.snapshot().generation;capture.setTransport(generation,{acknowledgeFrame:ack,acknowledgeImu:async()=>true});capture.status(generation,{protocol:"walkthu-android-capture-v1",sessionEpoch:"session",state:"warming"});
  await capture.receiveFrame(generation,originalFlowNativeRawFixture());return{capture,ack,reset};
}
describe("versioned native software observation capacity",()=>{
  it.each([0,80])("keeps ordinary processors at their existing %i boundary",async count=>{const s=await process(count);expect(s.capture.snapshot()).toMatchObject({framesProcessed:1,featureCount:count,frameAckSuccesses:1});s.capture.stop();});
  it("rejects81 through the default contract instead of silently widening it",async()=>{const s=await process(81);expect(s.capture.snapshot()).toMatchObject({phase:"failed",framesProcessed:0});expect(s.reset).toHaveBeenCalled();});
  it.each([81,511,512])("retains all%i actual observations only under explicit originalFlow512 contract",async count=>{const s=await process(count,true);expect(s.capture.snapshot()).toMatchObject({framesProcessed:1,featureState:"observed",featureCount:count,frameAckSuccesses:1,metricPose:null,walkingHeadingRad:null});s.capture.stop();});
  it("still rejects513 rather than truncating it",async()=>{const s=await process(513,true);expect(s.capture.snapshot()).toMatchObject({phase:"failed",framesProcessed:0});expect(s.reset).toHaveBeenCalled();});
  it.each([{protocol:"walkthu-capture-processing/v1",maxFeatureCount:512},{protocol:"public",maxFeatureCount:512},{protocol:"walkthu-original-flow-native-runtime/v1",maxFeatureCount:513}])("rejects mismatched version/limit before capture",value=>{expect(()=>captureProcessingFeatureCap(value as never)).toThrow("versioned-capture-processing-cap-required");});
});
