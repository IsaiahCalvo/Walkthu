import {expect,it,vi} from "vitest";
import {createWitnessCapturePort} from "../../../modules/walkthu-native-basalt/witness-v2/owned-capture-port";
it("auxiliary port construction and inactive setup never acquire an owner",()=>{
 const source={processFrame:vi.fn(async()=>({state:"unknown"as const,featureCount:0,reason:"authored"})),reset:vi.fn()},currentOwner=vi.fn(()=>null),retire=vi.fn();
 const port=createWitnessCapturePort({source,currentOwner,retire});
 expect(currentOwner).not.toHaveBeenCalled();expect(source.processFrame).not.toHaveBeenCalled();
 port.sourceScope({controllerId:"authored",generation:0,nativeSessionEpoch:null,active:false});port.processor!.reset?.();
 expect(currentOwner).not.toHaveBeenCalled();expect(retire).not.toHaveBeenCalled();
});
it("auxiliary absent processor cannot bind even an active source scope",()=>{
 const currentOwner=vi.fn(()=>null),retire=vi.fn(),port=createWitnessCapturePort({source:undefined,currentOwner,retire});
 port.sourceScope({controllerId:"authored",generation:1,nativeSessionEpoch:"authored-native",active:true});
 expect(port.processor).toBeUndefined();expect(currentOwner).not.toHaveBeenCalled();expect(retire).not.toHaveBeenCalled();
});
