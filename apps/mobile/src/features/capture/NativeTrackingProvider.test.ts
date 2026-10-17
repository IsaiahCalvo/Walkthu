// @vitest-environment jsdom
import { createElement } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NativeViewerProviderPortProps } from "./NativeViewerHostBridge";
import { NativeTrackingProvider } from "./NativeTrackingProvider";
import {nativeAuxiliaryFixture} from "../../../../web/src/components/viewer/indoor-tracking/native-auxiliary-fixture";
import { basaltViewerFixture } from "../../../../web/src/components/viewer/indoor-tracking/native-provider-basalt-fixture";

const mock=vi.hoisted(()=>({basalt:null as {ownerScope:string;onEvent:NativeViewerProviderPortProps["onEvent"];onClose:()=>void}|null,
  arcore:null as Record<string,unknown>|null,flow:null as {variant?:string;onAuxiliary?:NativeViewerProviderPortProps["onAuxiliary"];ownerScope:string;onEvent:NativeViewerProviderPortProps["onEvent"];onClose:()=>void}|null,native:null as {ownerScope:string;onClose:()=>void}|null,nativeV2:null as {onAuxiliary?:NativeViewerProviderPortProps["onAuxiliary"];ownerScope:string;onEvent:NativeViewerProviderPortProps["onEvent"];onClose:()=>void}|null,nativeV2Available:false,nativeV2Probe:null as Promise<{status:"available"|"unavailable"}>|null,nativeAvailable:false,nativeProbe:null as Promise<{status:"available"|"unavailable";positionAvailable:false}>|null,verified:false,badVersion:false,generic:false,genericProbe:null as Promise<{status:"unavailable"}>|null,capture:true,assets:true,arcoreModule:true,probeThrows:false,active:[] as string[]}));
vi.mock("react-native",async()=>{const React=await import("react");return{
  ScrollView:({children}:{children:React.ReactNode})=>React.createElement("div",null,children),StyleSheet:{create:(s:unknown)=>s},View:({children}:{children:React.ReactNode})=>React.createElement("div",null,children),
  Text:({children}:{children:React.ReactNode})=>React.createElement("span",null,children),
  Pressable:({children,onPress}:{children:React.ReactNode;onPress:()=>void})=>React.createElement("button",{onClick:onPress},children)};});
vi.mock("../../../modules/walkthu-indoor-capture",()=>({getIndoorCaptureView:()=>{if(mock.probeThrows)throw Error("optional-module-probe-failed");return mock.capture?{}:null;}}));
vi.mock("../../../modules/walkthu-vio-assets",()=>({getVioAssetFactory:()=>mock.assets?{}:null}));
vi.mock("../../../modules/walkthu-arcore-pose",()=>({getOptionalArcorePoseView:()=>{if(mock.probeThrows)throw Error("optional-module-probe-failed");return mock.arcoreModule?{}:null;}}));
vi.mock("./BasaltIndoorSession",async()=>{const React=await import("react");return{BasaltIndoorSession:(props:NonNullable<typeof mock.basalt>)=>{
  mock.basalt=props;React.useEffect(()=>{mock.active.push("basalt");return()=>{mock.active=mock.active.filter(s=>s!=="basalt");};},[]);
  return React.createElement("div",{"data-testid":"basalt-source"});}};});
vi.mock("../../../modules/walkthu-vio-assets/original-flow",()=>({probeOriginalFlowAssetCapability:async()=>({status:mock.verified?"available":"unavailable",assetsVerified:mock.verified,runtimeProtocol:mock.badVersion?"old":"walkthu-original-flow-native-worker-assets/v1",frontendSha256:"fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9",backendSha256:"659bc07edfef93fc786cd1c6314c1374b0053ae24c8fc8f88aaf70b23b63e701"})}));
vi.mock("../../../modules/walkthu-vio-assets/generic-flow",()=>({probeGenericFlowAssetCapability:()=>mock.genericProbe??Promise.resolve({status:mock.generic?"available":"unavailable"})}));
vi.mock("./OriginalFlowIndoorSession",async()=>{const React=await import("react");return{OriginalFlowIndoorSession:(props:NonNullable<typeof mock.flow>)=>{mock.flow=props;React.useEffect(()=>{mock.active.push("original-flow");return()=>{mock.active=mock.active.filter(s=>s!=="original-flow");};},[]);return React.createElement("div",{"data-testid":"original-flow-source"});}};});
vi.mock("../../../modules/walkthu-native-basalt/witness-v2/useNativeWitnessV2Source",()=>({probeNativeWitnessV2Capability:()=>mock.nativeV2Probe??Promise.resolve({status:mock.nativeV2Available?"available":"unavailable"})}));
vi.mock("../../../modules/walkthu-native-basalt/NativeBasaltWitnessIndoorSession",async()=>{const React=await import("react");return{NativeBasaltWitnessIndoorSession:(props:NonNullable<typeof mock.nativeV2>)=>{mock.nativeV2=props;React.useEffect(()=>{mock.active.push("native-basalt-v2");return()=>{mock.active=mock.active.filter(s=>s!=="native-basalt-v2");};},[]);return React.createElement("div",{"data-testid":"native-basalt-v2-source"});}};});
vi.mock("../../../modules/walkthu-native-basalt/ui/capability",()=>({probeNativeBasaltCapability:()=>mock.nativeProbe??Promise.resolve({status:mock.nativeAvailable?"available":"unavailable",positionAvailable:false})}));
vi.mock("../../../modules/walkthu-native-basalt/NativeBasaltIndoorSession",async()=>{const React=await import("react");return{NativeBasaltIndoorSession:(props:NonNullable<typeof mock.native>)=>{mock.native=props;React.useEffect(()=>{mock.active.push("native-basalt");return()=>{mock.active=mock.active.filter(s=>s!=="native-basalt");};},[]);return React.createElement("div",{"data-testid":"native-basalt-source"});}};});
vi.mock("./ArcoreIndoorSession",async()=>{const React=await import("react");return{ArcoreIndoorSession:(props:Record<string,unknown>)=>{
  mock.arcore=props;React.useEffect(()=>{mock.active.push("arcore");return()=>{mock.active=mock.active.filter(s=>s!=="arcore");};},[]);
  return React.createElement("div",{"data-testid":"arcore-source"});}};});
afterEach(()=>{cleanup();mock.active=[];mock.basalt=null;mock.arcore=null;mock.flow=null;mock.verified=false;mock.badVersion=false;mock.generic=false;mock.genericProbe=null;mock.capture=true;mock.assets=true;mock.arcoreModule=true;mock.probeThrows=false;mock.nativeV2=null;mock.nativeV2Available=false;mock.nativeV2Probe=null;mock.native=null;mock.nativeAvailable=false;mock.nativeProbe=null;});
const openOther=()=>fireEvent.click(screen.getByRole("button",{name:"Other camera options"}));
const request:NativeViewerProviderPortProps["request"]={schema:"walkthu-native-viewer/v1",ownerId:"owner",walkthroughId:"walk",navigationNonce:"navigation",requestId:"request",webSessionId:"web"};
describe("exclusive actual native viewer source chooser (native rendering seams)",()=>{
  it("mounts no camera until a source is explicitly chosen, then forwards exact OSS events",()=>{
    const onEvent=vi.fn(),onClose=vi.fn();render(createElement(NativeTrackingProvider,{request,onEvent,onClose}));
    expect(mock.active).toEqual([]);openOther();fireEvent.click(screen.getByRole("button",{name:"Open-source camera motion"}));
    expect(mock.active).toEqual(["basalt"]);expect(screen.queryByRole("button",{name:"ARCore camera motion"})).toBeNull();
    expect(mock.basalt!.ownerScope).toBe(request.requestId);const fixture=basaltViewerFixture();act(()=>mock.basalt!.onEvent(fixture.nativeEvent,fixture.diagnostic));
    expect(onEvent).toHaveBeenCalledWith(fixture.nativeEvent,fixture.diagnostic);act(()=>mock.basalt!.onClose());expect(onClose).toHaveBeenCalledTimes(1);
  });
  it("keeps ARCore external-viewer-only and never starts a simultaneous OSS camera",()=>{
    render(createElement(NativeTrackingProvider,{request,onEvent:vi.fn(),onClose:vi.fn()}));openOther();fireEvent.click(screen.getByRole("button",{name:"ARCore camera motion"}));
    expect(mock.active).toEqual(["arcore"]);expect(mock.arcore).toMatchObject({ownerScope:"request",locationAuthority:"external-viewer",allowConditionalSdkPlane:true});
    expect(mock.arcore!.plan).toBeUndefined();expect(mock.arcore!.createNativeHandoff).toBeUndefined();expect(screen.queryByTestId("basalt-source")).toBeNull();
  });
  it("closes an unchosen request and remounts a fresh choice only after the old request unmounts",()=>{
    const close=vi.fn();const view=render(createElement(NativeTrackingProvider,{key:"first",request,onEvent:vi.fn(),onClose:close}));
    fireEvent.click(screen.getByRole("button",{name:"Cancel camera motion"}));expect(close).toHaveBeenCalledTimes(1);expect(mock.active).toEqual([]);
    openOther();fireEvent.click(screen.getByRole("button",{name:"Open-source camera motion"}));expect(mock.active).toEqual(["basalt"]);
    view.rerender(createElement(NativeTrackingProvider,{key:"second",request:{...request,requestId:"second"},onEvent:vi.fn(),onClose:close}));
    expect(mock.active).toEqual([]);openOther();fireEvent.click(screen.getByRole("button",{name:"ARCore camera motion"}));expect(mock.active).toEqual(["arcore"]);
  });
  it("does not offer the new source without verified versioned assets",async()=>{render(createElement(NativeTrackingProvider,{request,onEvent:vi.fn(),onClose:vi.fn()}));expect(screen.queryByRole("button",{name:"Previous experimental tracking"})).toBeNull();expect(mock.active).toEqual([]);});
  it("mounts the new source only after verified capability and explicit selection",async()=>{mock.verified=true;render(createElement(NativeTrackingProvider,{request,onEvent:vi.fn(),onClose:vi.fn()}));openOther();const button=await screen.findByRole("button",{name:"Previous experimental tracking"});expect(mock.active).toEqual([]);fireEvent.click(button);expect(mock.active).toEqual(["original-flow"]);expect(mock.flow!.ownerScope).toBe(request.requestId);expect(screen.queryByTestId("basalt-source")).toBeNull();expect(screen.queryByTestId("arcore-source")).toBeNull();});
  it("retires selection when request identity changes even without an external React key",async()=>{mock.verified=true;const ui=render(createElement(NativeTrackingProvider,{request,onEvent:vi.fn(),onClose:vi.fn()}));openOther();fireEvent.click(await screen.findByRole("button",{name:"Previous experimental tracking"}));ui.rerender(createElement(NativeTrackingProvider,{request:{...request,requestId:"fresh"},onEvent:vi.fn(),onClose:vi.fn()}));await waitFor(()=>expect(mock.active).toEqual([]));expect(screen.queryByTestId("original-flow-source")).toBeNull();});

  it("does not expose an old asset protocol even with a truthy verification claim",async()=>{mock.verified=true;mock.badVersion=true;render(createElement(NativeTrackingProvider,{request,onEvent:vi.fn(),onClose:vi.fn()}));await act(async()=>{await Promise.resolve();});expect(screen.queryByRole("button",{name:"Previous experimental tracking"})).toBeNull();});

  it("forwards the optional auxiliary port only to the chosen original Flow source",async()=>{mock.verified=true;const sink=vi.fn();render(createElement(NativeTrackingProvider,{request,onEvent:vi.fn(),onClose:vi.fn(),onAuxiliary:sink}));openOther();fireEvent.click(await screen.findByRole("button",{name:"Previous experimental tracking"}));const delivery=nativeAuxiliaryFixture(request.requestId);act(()=>mock.flow!.onAuxiliary?.(delivery));expect(sink).toHaveBeenCalledWith(delivery);expect(mock.basalt).toBeNull();expect(mock.arcore).toBeNull();});

});

it("selects generic current-model source explicitly with no simultaneous baseline",async()=>{mock.generic=true;mock.verified=true;render(createElement(NativeTrackingProvider,{request,onEvent:vi.fn(),onClose:vi.fn()}));fireEvent.click(await screen.findByRole("button",{name:"Experimental camera tracking"}));expect(mock.flow!.variant).toBe("generic321a");expect(mock.active).toEqual(["original-flow"]);});

it("keeps current-model action primary and other explicit choices collapsed",async()=>{mock.generic=true;mock.verified=true;render(createElement(NativeTrackingProvider,{request,onEvent:vi.fn(),onClose:vi.fn()}));expect(await screen.findByRole("button",{name:"Experimental camera tracking"})).toBeTruthy();expect(screen.queryByRole("button",{name:"Previous experimental tracking"})).toBeNull();expect(screen.queryByRole("button",{name:"ARCore camera motion"})).toBeNull();openOther();expect(await screen.findByRole("button",{name:"Previous experimental tracking"})).toBeTruthy();expect(screen.getByRole("button",{name:"Cancel camera motion"})).toBeTruthy();expect(mock.active).toEqual([]);});

it("keeps the native source absent without verified packaged runtime admission",async()=>{render(createElement(NativeTrackingProvider,{request,onEvent:vi.fn(),onClose:vi.fn()}));openOther();await act(async()=>{await Promise.resolve();});expect(screen.queryByRole("button",{name:"Native camera processing · position unavailable"})).toBeNull();expect(mock.active).toEqual([]);});
it("mounts only the explicitly chosen admitted native session with no position publication port",async()=>{mock.nativeAvailable=true;const onEvent=vi.fn(),onClose=vi.fn();render(createElement(NativeTrackingProvider,{request,onEvent,onClose}));expect(mock.active).toEqual([]);openOther();fireEvent.click(await screen.findByRole("button",{name:"Native camera processing · position unavailable"}));expect(mock.active).toEqual(["native-basalt"]);expect(mock.native).toEqual({ownerScope:request.requestId,onClose});expect(mock.basalt).toBeNull();expect(mock.flow).toBeNull();expect(mock.arcore).toBeNull();expect(onEvent).not.toHaveBeenCalled();act(()=>mock.native!.onClose());expect(onClose).toHaveBeenCalledOnce();});
it("unmounts the native owner on a new request and requires a new explicit selection",async()=>{mock.nativeAvailable=true;const props={request,onEvent:vi.fn(),onClose:vi.fn()};const ui=render(createElement(NativeTrackingProvider,props));openOther();fireEvent.click(await screen.findByRole("button",{name:"Native camera processing · position unavailable"}));expect(mock.active).toEqual(["native-basalt"]);ui.rerender(createElement(NativeTrackingProvider,{...props,request:{...request,requestId:"new-native-owner"}}));await waitFor(()=>expect(mock.active).toEqual([]));expect(screen.queryByTestId("native-basalt-source")).toBeNull();});
it("does not install a late capability response into a replacement request",async()=>{let resolve!:(v:{status:"available";positionAvailable:false})=>void;mock.nativeProbe=new Promise(r=>{resolve=r;});const props={request,onEvent:vi.fn(),onClose:vi.fn()},ui=render(createElement(NativeTrackingProvider,props));mock.nativeProbe=null;ui.rerender(createElement(NativeTrackingProvider,{...props,request:{...request,requestId:"replacement"}}));await act(async()=>{resolve({status:"available",positionAvailable:false});await Promise.resolve();});openOther();expect(screen.queryByRole("button",{name:"Native camera processing · position unavailable"})).toBeNull();expect(mock.active).toEqual([]);});

it("keeps CABI2 absent before independently admitted runtime capability",async()=>{render(createElement(NativeTrackingProvider,{request,onEvent:vi.fn(),onClose:vi.fn()}));openOther();await act(async()=>{await Promise.resolve();});expect(screen.queryByRole("button",{name:"Experimental native camera tracking"})).toBeNull();expect(mock.active).toEqual([]);});
it("mounts only explicit CABI2 and forwards its real event port",async()=>{mock.nativeV2Available=true;mock.nativeAvailable=true;const onEvent=vi.fn(),onClose=vi.fn();render(createElement(NativeTrackingProvider,{request,onEvent,onClose}));openOther();fireEvent.click(await screen.findByRole("button",{name:"Experimental native camera tracking"}));expect(mock.active).toEqual(["native-basalt-v2"]);expect(mock.nativeV2).toEqual({ownerScope:request.requestId,onEvent,onClose});expect(mock.native).toBeNull();});
it("retires CABI2 selection when the request owner changes",async()=>{mock.nativeV2Available=true;const props={request,onEvent:vi.fn(),onClose:vi.fn()};const view=render(createElement(NativeTrackingProvider,props));openOther();fireEvent.click(await screen.findByRole("button",{name:"Experimental native camera tracking"}));view.rerender(createElement(NativeTrackingProvider,{...props,request:{...request,requestId:"replacement-v2"}}));await waitFor(()=>expect(mock.active).toEqual([]));expect(screen.queryByTestId("native-basalt-v2-source")).toBeNull();});
it("ignores late capability from a retired CABI2 request",async()=>{let resolve!:(v:{status:"available"})=>void;mock.nativeV2Probe=new Promise(r=>{resolve=r;});const props={request,onEvent:vi.fn(),onClose:vi.fn()},view=render(createElement(NativeTrackingProvider,props));mock.nativeV2Probe=null;view.rerender(createElement(NativeTrackingProvider,{...props,request:{...request,requestId:"fresh-v2"}}));await act(async()=>{resolve({status:"available"});await Promise.resolve();});openOther();expect(screen.queryByRole("button",{name:"Experimental native camera tracking"})).toBeNull();expect(mock.active).toEqual([]);});

it("forwards auxiliary only to the explicitly chosen CABI2 source",async()=>{mock.nativeV2Available=true;const sink=vi.fn();render(createElement(NativeTrackingProvider,{request,onEvent:vi.fn(),onClose:vi.fn(),onAuxiliary:sink}));openOther();fireEvent.click(await screen.findByRole("button",{name:"Experimental native camera tracking"}));const delivery=nativeAuxiliaryFixture(request.requestId);act(()=>mock.nativeV2!.onAuxiliary?.(delivery));expect(sink).toHaveBeenCalledWith(delivery);expect(mock.active).toEqual(["native-basalt-v2"]);expect(mock.flow).toBeNull();expect(mock.native).toBeNull();});

it("reports settled absent modules once without offering Android-only camera sources",async()=>{
  mock.capture=false;mock.assets=false;mock.arcoreModule=false;const unavailable=vi.fn();
  const ui=render(createElement(NativeTrackingProvider,{request,onEvent:vi.fn(),onClose:vi.fn(),onUnavailable:unavailable}));
  await waitFor(()=>expect(unavailable).toHaveBeenCalledTimes(1));
  expect(mock.active).toEqual([]);expect(screen.queryByRole("button",{name:"Open-source camera motion"})).toBeNull();
  expect(screen.queryByRole("button",{name:"ARCore camera motion"})).toBeNull();
  expect(screen.queryByRole("button",{name:"Other camera options"})).toBeNull();
  expect(screen.getByRole("button",{name:"Cancel camera motion"})).toBeTruthy();
  ui.rerender(createElement(NativeTrackingProvider,{request,onEvent:vi.fn(),onClose:vi.fn(),onUnavailable:()=>unavailable()}));
  expect(unavailable).toHaveBeenCalledTimes(1);
});
it("does not declare absence while a current capability remains pending",async()=>{
  mock.assets=false;mock.arcoreModule=false;let resolve!:(v:{status:"available"|"unavailable"})=>void;
  mock.nativeV2Probe=new Promise(r=>{resolve=r;});const unavailable=vi.fn();
  render(createElement(NativeTrackingProvider,{request,onEvent:vi.fn(),onClose:vi.fn(),onUnavailable:unavailable}));
  await act(async()=>{await Promise.resolve();});expect(unavailable).not.toHaveBeenCalled();
  await act(async()=>{resolve({status:"available"});await Promise.resolve();});
  openOther();expect(screen.getByRole("button",{name:"Experimental native camera tracking"})).toBeTruthy();
  expect(unavailable).not.toHaveBeenCalled();expect(mock.active).toEqual([]);
});
it("requires both capture and asset modules for the legacy Basalt option",async()=>{
  mock.assets=false;mock.arcoreModule=false;const unavailable=vi.fn();
  render(createElement(NativeTrackingProvider,{request,onEvent:vi.fn(),onClose:vi.fn(),onUnavailable:unavailable}));
  await waitFor(()=>expect(unavailable).toHaveBeenCalledOnce());
  expect(screen.queryByRole("button",{name:"Open-source camera motion"})).toBeNull();expect(mock.active).toEqual([]);
});
it("handles optional-module lookup failures as unavailable without mounting a camera",async()=>{
  mock.probeThrows=true;const unavailable=vi.fn();
  render(createElement(NativeTrackingProvider,{request,onEvent:vi.fn(),onClose:vi.fn(),onUnavailable:unavailable}));
  await waitFor(()=>expect(unavailable).toHaveBeenCalledOnce());expect(mock.active).toEqual([]);
});
it("ignores an absent reply from a retired request when the replacement has a usable module",async()=>{
  mock.assets=false;mock.arcoreModule=false;let resolve!:(v:{status:"available"|"unavailable"})=>void;
  mock.nativeV2Probe=new Promise(r=>{resolve=r;});const oldUnavailable=vi.fn(),nextUnavailable=vi.fn();
  const ui=render(createElement(NativeTrackingProvider,{request,onEvent:vi.fn(),onClose:vi.fn(),onUnavailable:oldUnavailable}));
  mock.nativeV2Probe=null;mock.nativeV2Available=true;
  ui.rerender(createElement(NativeTrackingProvider,{request:{...request,requestId:"replacement-capability"},onEvent:vi.fn(),onClose:vi.fn(),onUnavailable:nextUnavailable}));
  await act(async()=>{resolve({status:"unavailable"});await Promise.resolve();});
  openOther();expect(screen.getByRole("button",{name:"Experimental native camera tracking"})).toBeTruthy();
  expect(oldUnavailable).not.toHaveBeenCalled();expect(nextUnavailable).not.toHaveBeenCalled();expect(mock.active).toEqual([]);
});
it("does not offer a verified artifact without its required native capture source",async()=>{
  mock.capture=false;mock.arcoreModule=false;mock.generic=true;mock.nativeV2Available=true;mock.nativeAvailable=true;mock.verified=true;
  const unavailable=vi.fn();render(createElement(NativeTrackingProvider,{request,onEvent:vi.fn(),onClose:vi.fn(),onUnavailable:unavailable}));
  await waitFor(()=>expect(unavailable).toHaveBeenCalledOnce());
  expect(screen.queryByRole("button",{name:"Experimental camera tracking"})).toBeNull();
  expect(screen.queryByRole("button",{name:"Other camera options"})).toBeNull();expect(mock.active).toEqual([]);
});
it("restarts capability ownership for a new navigation even if the request ID is reused",async()=>{
  mock.assets=false;mock.arcoreModule=false;let resolve!:(v:{status:"available"|"unavailable"})=>void;
  mock.nativeV2Probe=new Promise(r=>{resolve=r;});const oldUnavailable=vi.fn(),nextUnavailable=vi.fn();
  const ui=render(createElement(NativeTrackingProvider,{request,onEvent:vi.fn(),onClose:vi.fn(),onUnavailable:oldUnavailable}));
  mock.nativeV2Probe=null;mock.nativeV2Available=true;
  ui.rerender(createElement(NativeTrackingProvider,{request:{...request,navigationNonce:"fresh-navigation"},onEvent:vi.fn(),onClose:vi.fn(),onUnavailable:nextUnavailable}));
  await act(async()=>{resolve({status:"unavailable"});await Promise.resolve();});
  openOther();expect(screen.getByRole("button",{name:"Experimental native camera tracking"})).toBeTruthy();
  expect(oldUnavailable).not.toHaveBeenCalled();expect(nextUnavailable).not.toHaveBeenCalled();expect(mock.active).toEqual([]);
});
it("reports proven camera absence even when an irrelevant asset inspection never returns",async()=>{
  mock.capture=false;mock.arcoreModule=false;mock.genericProbe=new Promise(()=>{});const unavailable=vi.fn();
  const ui=render(createElement(NativeTrackingProvider,{request,onEvent:vi.fn(),onClose:vi.fn(),onUnavailable:unavailable}));
  await waitFor(()=>expect(unavailable).toHaveBeenCalledOnce());
  expect(screen.getByText(/Camera motion is unavailable in this build/)).toBeTruthy();expect(mock.active).toEqual([]);
  ui.rerender(createElement(NativeTrackingProvider,{request,onEvent:vi.fn(),onClose:vi.fn(),onUnavailable:()=>unavailable()}));
  expect(unavailable).toHaveBeenCalledOnce();
});
it("keeps an available ARCore source despite a missing capture module and pending unrelated inspection",async()=>{
  mock.capture=false;mock.arcoreModule=true;mock.genericProbe=new Promise(()=>{});const unavailable=vi.fn();
  render(createElement(NativeTrackingProvider,{request,onEvent:vi.fn(),onClose:vi.fn(),onUnavailable:unavailable}));
  await act(async()=>{await Promise.resolve();});openOther();
  expect(screen.getByRole("button",{name:"ARCore camera motion"})).toBeTruthy();expect(unavailable).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"ARCore camera motion"}));expect(mock.active).toEqual(["arcore"]);
});
