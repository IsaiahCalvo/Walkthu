// @vitest-environment jsdom
// Actual effect owner with authored source/port and throwing presentation callback.
import {act,cleanup,renderHook,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import type {NativeWitnessV2Port,WitnessV2Close} from "./session";
import type {NativeWitnessV2CaptureOptions} from "./capture";
import type {IndoorCaptureProcessor} from "../../../src/features/capture/indoor-capture-controller";
const h=vi.hoisted(()=>({port:null as NativeWitnessV2Port|null,options:null as NativeWitnessV2CaptureOptions|null,close:vi.fn<()=>Promise<WitnessV2Close>>(),lookup:vi.fn()}));
vi.mock("./optional",()=>({getOptionalNativeWitnessV2:()=>{h.lookup();return h.port;}}));
vi.mock("./build",async()=>{const {authoredAdmission}=await import("./fixtures");return{getPackagedNativeWitnessV2Build:()=>({protocol:"walkthu-packaged-native-basalt-witness/v2",artifact:authoredAdmission,algorithmConfigText:"{}",processingImplementationSha256:"a".repeat(64),manifestSha256:"a".repeat(64)})};});
vi.mock("./capture",()=>({createNativeWitnessV2Capture:(options:NativeWitnessV2CaptureOptions)=>{h.options=options;const processor:IndoorCaptureProcessor={reset:()=>undefined,processFrame:()=>({state:"unknown",featureCount:0,reason:"authored-source-boundary"})};return{processor,close:()=>h.close()};}}));
import {authoredV2} from "./fixtures";
import {useNativeWitnessV2Source} from "./useNativeWitnessV2Source";
beforeEach(()=>{h.port=authoredV2().port;h.options=null;h.lookup.mockClear();h.close.mockReset().mockResolvedValue({disposed:true,nativeDestroyed:false,binderDeathObserved:false,processExitObserved:false,reason:"authored-no-native-process"});});afterEach(cleanup);
const consumer=()=>{throw Error("authored-consumer-delivery-failure");};
it("throwing unmount withdrawal cannot skip exact-source cleanup",async()=>{const ui=renderHook(()=>useNativeWitnessV2Source({enabled:true,onEvent:consumer}));await waitFor(()=>expect(ui.result.current.status).toBe("ready"));expect(()=>ui.unmount()).not.toThrow();await waitFor(()=>expect(h.close).toHaveBeenCalledOnce());expect(h.lookup).toHaveBeenCalledOnce();});
it("throwing explicit withdrawal cannot block the close promise",async()=>{const ui=renderHook(()=>useNativeWitnessV2Source({enabled:true,onEvent:consumer}));await waitFor(()=>expect(ui.result.current.status).toBe("ready"));let result:WitnessV2Close|undefined;await act(async()=>{result=await ui.result.current.close();});expect(result?.disposed).toBe(true);ui.unmount();expect(h.close).toHaveBeenCalledOnce();});
it("throwing failure withdrawal cannot hide failed source state",async()=>{const ui=renderHook(()=>useNativeWitnessV2Source({enabled:true,onEvent:consumer}));await waitFor(()=>expect(ui.result.current.status).toBe("ready"));act(()=>h.options?.onState?.({phase:"failed",reason:"authored-source-failure",completed:0,startupFramesNotAdmitted:0}));expect(ui.result.current.status).toBe("failed");ui.unmount();await waitFor(()=>expect(h.close).toHaveBeenCalledOnce());});
