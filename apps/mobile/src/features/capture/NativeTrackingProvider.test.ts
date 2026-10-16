// @vitest-environment jsdom
import { createElement } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NativeViewerProviderPortProps } from "./NativeViewerHostBridge";
import { NativeTrackingProvider } from "./NativeTrackingProvider";
import { basaltViewerFixture } from "../../../../web/src/components/viewer/indoor-tracking/native-provider-basalt-fixture";

const mock=vi.hoisted(()=>({basalt:null as {ownerScope:string;onEvent:NativeViewerProviderPortProps["onEvent"];onClose:()=>void}|null,
  arcore:null as Record<string,unknown>|null,active:[] as string[]}));
vi.mock("react-native",async()=>{const React=await import("react");return{
  StyleSheet:{create:(s:unknown)=>s},View:({children}:{children:React.ReactNode})=>React.createElement("div",null,children),
  Text:({children}:{children:React.ReactNode})=>React.createElement("span",null,children),
  Pressable:({children,onPress}:{children:React.ReactNode;onPress:()=>void})=>React.createElement("button",{onClick:onPress},children)};});
vi.mock("./BasaltIndoorSession",async()=>{const React=await import("react");return{BasaltIndoorSession:(props:NonNullable<typeof mock.basalt>)=>{
  mock.basalt=props;React.useEffect(()=>{mock.active.push("basalt");return()=>{mock.active=mock.active.filter(s=>s!=="basalt");};},[]);
  return React.createElement("div",{"data-testid":"basalt-source"});}};});
vi.mock("./ArcoreIndoorSession",async()=>{const React=await import("react");return{ArcoreIndoorSession:(props:Record<string,unknown>)=>{
  mock.arcore=props;React.useEffect(()=>{mock.active.push("arcore");return()=>{mock.active=mock.active.filter(s=>s!=="arcore");};},[]);
  return React.createElement("div",{"data-testid":"arcore-source"});}};});
afterEach(()=>{cleanup();mock.active=[];mock.basalt=null;mock.arcore=null;});
const request:NativeViewerProviderPortProps["request"]={schema:"walkthu-native-viewer/v1",ownerId:"owner",walkthroughId:"walk",navigationNonce:"navigation",requestId:"request",webSessionId:"web"};
describe("exclusive actual native viewer source chooser (native rendering seams)",()=>{
  it("mounts no camera until a source is explicitly chosen, then forwards exact OSS events",()=>{
    const onEvent=vi.fn(),onClose=vi.fn();render(createElement(NativeTrackingProvider,{request,onEvent,onClose}));
    expect(mock.active).toEqual([]);fireEvent.click(screen.getByRole("button",{name:"Open-source camera motion"}));
    expect(mock.active).toEqual(["basalt"]);expect(screen.queryByRole("button",{name:"ARCore camera motion"})).toBeNull();
    expect(mock.basalt!.ownerScope).toBe(request.requestId);const fixture=basaltViewerFixture();act(()=>mock.basalt!.onEvent(fixture.nativeEvent,fixture.diagnostic));
    expect(onEvent).toHaveBeenCalledWith(fixture.nativeEvent,fixture.diagnostic);act(()=>mock.basalt!.onClose());expect(onClose).toHaveBeenCalledTimes(1);
  });
  it("keeps ARCore external-viewer-only and never starts a simultaneous OSS camera",()=>{
    render(createElement(NativeTrackingProvider,{request,onEvent:vi.fn(),onClose:vi.fn()}));fireEvent.click(screen.getByRole("button",{name:"ARCore camera motion"}));
    expect(mock.active).toEqual(["arcore"]);expect(mock.arcore).toMatchObject({ownerScope:"request",locationAuthority:"external-viewer",allowConditionalSdkPlane:true});
    expect(mock.arcore!.plan).toBeUndefined();expect(mock.arcore!.createNativeHandoff).toBeUndefined();expect(screen.queryByTestId("basalt-source")).toBeNull();
  });
  it("closes an unchosen request and remounts a fresh choice only after the old request unmounts",()=>{
    const close=vi.fn();const view=render(createElement(NativeTrackingProvider,{key:"first",request,onEvent:vi.fn(),onClose:close}));
    fireEvent.click(screen.getByRole("button",{name:"Cancel camera motion"}));expect(close).toHaveBeenCalledTimes(1);expect(mock.active).toEqual([]);
    fireEvent.click(screen.getByRole("button",{name:"Open-source camera motion"}));expect(mock.active).toEqual(["basalt"]);
    view.rerender(createElement(NativeTrackingProvider,{key:"second",request:{...request,requestId:"second"},onEvent:vi.fn(),onClose:close}));
    expect(mock.active).toEqual([]);fireEvent.click(screen.getByRole("button",{name:"ARCore camera motion"}));expect(mock.active).toEqual(["arcore"]);
  });
});
