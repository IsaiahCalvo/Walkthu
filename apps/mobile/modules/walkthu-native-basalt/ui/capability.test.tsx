// Authored inspection seams only; no Service binding, ELF load or runtime proof is created.
import {afterEach,expect,it,vi} from "vitest";
import {bindNativeBasaltPort,type NativeOwnedModule} from "../owned-port";
import type {NativeInspection} from "../index";
const h=vi.hoisted(()=>({build:true,badManifest:false,proof:true,lookup:vi.fn(),inspect:vi.fn()}));
vi.mock("../index",()=>({NATIVE_BASALT_PROTOCOL:"walkthu-native-basalt-owned-port/v2",getOptionalNativeBasalt:()=>h.lookup()}));
vi.mock("./packaged-native-build",()=>({getPackagedNativeBasaltBuild:()=>h.build?{protocol:"walkthu-packaged-android-native-basalt/v1",manifestSha256:h.badManifest?"bad":"a".repeat(64),processingImplementationSha256:"b".repeat(64),algorithmConfigText:"{}",artifact:{kind:"android-ndk-native-batch/v1",abi:"x86_64",artifactSha256:"c".repeat(64),sourceReceiptSha256:"d".repeat(64),fullNdkLinkProofSha256:"e".repeat(64),nativeRuntimeProofSha256:h.proof?"f".repeat(64):"",jniFacadeSha256:"a423809fbc8c353137cd89fadb3639ae3eda6789b77c6ca87030271cc71fe0cb"}}:null}));
import {probeNativeBasaltCapability} from "./capability";
const available={status:"available",protocol:"walkthu-native-basalt-owned-port/v2",artifact:{artifactSha256:"c".repeat(64),abi:"x86_64",bytes:100,sourceReceiptSha256:"d".repeat(64),identityScope:"authored",androidRuntimeQualified:false,hardwareQualified:false},runtimeChecked:false,nativeQualified:false,hardwareQualified:false,metricPose:null};
afterEach(()=>{h.build=true;h.badManifest=false;h.proof=true;h.lookup.mockReset();h.inspect.mockReset();vi.useRealTimers();});
it("does not look up native code without a packaged runtime admission",async()=>{h.build=false;expect(await probeNativeBasaltCapability()).toEqual({status:"unavailable",positionAvailable:false});expect(h.lookup).not.toHaveBeenCalled();});
it("requires actual matching inspection while calling no create or reservation",async()=>{const create=vi.fn(),reserveOwner=vi.fn();h.inspect.mockResolvedValue(available);h.lookup.mockReturnValue({inspect:h.inspect,create,reserveOwner});expect(await probeNativeBasaltCapability()).toEqual({status:"available",positionAvailable:false});expect(h.inspect).toHaveBeenCalledOnce();expect(create).not.toHaveBeenCalled();expect(reserveOwner).not.toHaveBeenCalled();});
it("treats missing optional module and throwing lookup as unavailable",async()=>{h.lookup.mockReturnValue(null);expect((await probeNativeBasaltCapability()).status).toBe("unavailable");h.lookup.mockImplementation(()=>{throw Error("authored missing optional import");});expect((await probeNativeBasaltCapability()).status).toBe("unavailable");});
it("does not substitute a compile-only artifact for independent runtime proof",async()=>{h.proof=false;h.inspect.mockResolvedValue(available);h.lookup.mockReturnValue({inspect:h.inspect});expect((await probeNativeBasaltCapability()).status).toBe("unavailable");});
it("rejects malformed manifest before native inspection",async()=>{h.badManifest=true;expect((await probeNativeBasaltCapability()).status).toBe("unavailable");expect(h.lookup).not.toHaveBeenCalled();});
it("rejects mismatched actual artifact, stale protocol and rejected inspection",async()=>{h.lookup.mockReturnValue({inspect:h.inspect});for(const value of [{...available,artifact:{...available.artifact,artifactSha256:"0".repeat(64)}},{...available,protocol:"old-owner-protocol"}]){h.inspect.mockResolvedValue(value);expect((await probeNativeBasaltCapability()).status).toBe("unavailable");}h.inspect.mockRejectedValue(Error("authored no response"));expect((await probeNativeBasaltCapability()).status).toBe("unavailable");});

it("inherits the real port inspection deadline and ignores late native delivery without a lease",async()=>{
 vi.useFakeTimers();let finish!:(value:NativeInspection)=>void;
 const pending=new Promise<NativeInspection>(resolve=>{finish=resolve;});
 const unavailable={status:"unavailable" as const,protocol:"walkthu-native-basalt-owned-port/v2" as const,reason:"authored",nativeQualified:false as const,hardwareQualified:false as const,metricPose:null};
 const native={protocol:()=>unavailable.protocol,inspect:()=>pending,reserveOwner:vi.fn(()=>unavailable),createOwned:vi.fn(async()=>unavailable),submitOwned:vi.fn(async()=>unavailable),pumpOwned:vi.fn(async()=>unavailable),closeOwned:vi.fn(async()=>unavailable),withdrawOwned:vi.fn(),addListener:()=>({remove(){}})} satisfies NativeOwnedModule;
 h.lookup.mockReturnValue(bindNativeBasaltPort(native));
 const result=probeNativeBasaltCapability();await vi.advanceTimersByTimeAsync(5000);
 expect(await result).toEqual({status:"unavailable",positionAvailable:false});
 finish({...unavailable,status:"unavailable",reason:"authored late inspection"});await Promise.resolve();
 expect(await result).toEqual({status:"unavailable",positionAvailable:false});
 expect(native.reserveOwner).not.toHaveBeenCalled();expect(native.withdrawOwned).not.toHaveBeenCalled();expect(native.createOwned).not.toHaveBeenCalled();expect(vi.getTimerCount()).toBe(0);
});
