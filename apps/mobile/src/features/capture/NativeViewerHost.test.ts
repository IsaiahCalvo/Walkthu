// @vitest-environment jsdom
import type {NativeViewerProviderPortProps} from "./NativeViewerHostBridge";
import {nativeAuxiliaryFixture} from "../../../../web/src/components/viewer/indoor-tracking/native-auxiliary-fixture";
import { createElement, type PropsWithChildren } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runInNewContext } from "node:vm";
import type { WebViewProps } from "react-native-webview";
import type { ArcoreIndoorSessionProps } from "./ArcoreIndoorSession";
import { NativeViewerHost } from "./NativeViewerHost";
import { nativeProviderFixture } from "../../../../web/src/components/viewer/indoor-tracking/native-provider-fixture";

const mock=vi.hoisted(()=>({web:null as WebViewProps|null,source:null as ArcoreIndoorSessionProps|null,
  scripts:[] as string[],serial:0,listeners:new Set<(state:string)=>void>(),
  requestCameraPermission:vi.fn(async()=>({status:"denied",granted:false,canAskAgain:false,expires:"never"}))}));
vi.mock("expo-modules-core",()=>({uuid:{v4:()=>`00000000-0000-4000-8000-${String(++mock.serial).padStart(12,"0")}`}}));
// The real provider imports its optional capture session; this host fixture never starts that camera.
vi.mock("expo-camera",()=>({Camera:{requestCameraPermissionsAsync:mock.requestCameraPermission}}));
vi.mock("react-native",async()=>{
  const React=await import("react");
  return {AppState:{currentState:"active",addEventListener:(_name:string,fn:(state:string)=>void)=>{mock.listeners.add(fn);return{remove:()=>mock.listeners.delete(fn)};}},
    ScrollView:({children}:PropsWithChildren)=>React.createElement("div",null,children),
    StyleSheet:{create:(styles:unknown)=>styles},View:({children}:PropsWithChildren)=>React.createElement("div",null,children),
    Text:({children}:PropsWithChildren)=>React.createElement("span",null,children),
    Pressable:({children,onPress}:{children?:React.ReactNode;onPress?:()=>void})=>React.createElement("button",{onClick:onPress},children)};
});
vi.mock("react-native-webview",async()=>{
  const React=await import("react");
  return {WebView:React.forwardRef(function TestWebView(props:WebViewProps,ref){mock.web=props;
    React.useImperativeHandle(ref,()=>({injectJavaScript:(script:string)=>mock.scripts.push(script)}),[]);
    return React.createElement("div",{"data-testid":"real-host-webview-seam"});})};
});
vi.mock("../../../modules/walkthu-indoor-capture",()=>({getIndoorCaptureView:()=>({})}));
vi.mock("../../../modules/walkthu-vio-assets",()=>({getVioAssetFactory:()=>({})}));
vi.mock("../../../modules/walkthu-arcore-pose",()=>({getOptionalArcorePoseView:()=>({})}));
vi.mock("./BasaltIndoorSession",()=>({BasaltIndoorSession:()=>null}));
vi.mock("./OriginalFlowIndoorSession",()=>({OriginalFlowIndoorSession:()=>null}));
vi.mock("./ArcoreIndoorSession",async()=>{
  const React=await import("react");
  return {ArcoreIndoorSession:(props:ArcoreIndoorSessionProps)=>{mock.source=props;return React.createElement("div",{"data-testid":"native-source-seam"});}};
});
afterEach(()=>{cleanup();try{expect(mock.requestCameraPermission).not.toHaveBeenCalled();}
  finally{mock.requestCameraPermission.mockClear();mock.web=null;mock.source=null;mock.scripts=[];mock.serial=0;mock.listeners.clear();}});
const url="https://viewer.test/walkthroughs/walk";
type LoadEvent=Parameters<NonNullable<WebViewProps["onLoadStart"]>>[0];
type MessageEvent=Parameters<NonNullable<WebViewProps["onMessage"]>>[0];
function load(target=url){act(()=>{mock.web!.onLoadStart!({nativeEvent:{url:target}} as LoadEvent);mock.web!.onLoadEnd!({nativeEvent:{url:target}} as LoadEvent);});}
function descriptor(){const raw=mock.scripts.findLast(s=>s.startsWith("window.__WALKTHU_NATIVE_VIEWER_V1__="))!;
  return JSON.parse(raw.slice("window.__WALKTHU_NATIVE_VIEWER_V1__=".length,-";true;".length)) as Record<string,unknown>|null;}
function command(kind:string,extra:Record<string,unknown>={}){return{...descriptor(),kind,requestId:"current-web-request",webSessionId:"current-web-session",...extra};}
function receive(data:unknown,target=url){
  act(()=>mock.web!.onMessage!({nativeEvent:{data:JSON.stringify(data),url:target}} as MessageEvent));
  // Existing lifecycle controls choose ARCore explicitly; selection itself has a separate test.
  const other=screen.queryByRole("button",{name:"Other camera options"});if(other)fireEvent.click(other);
  const choose=screen.queryByRole("button",{name:"ARCore camera motion"});if(choose)fireEvent.click(choose);
}

describe("actual NativeViewerHost component (mock native rendering, real lifecycle/bridge)",()=>{
  it("mounts the real default source in external-viewer mode only after a current web request",()=>{
    render(createElement(NativeViewerHost,{viewerUrl:url,ownerId:"owner",walkthroughId:"walk"}));
    expect(screen.queryByTestId("native-source-seam")).toBeNull();load();receive(command("start"));
    expect(screen.getByTestId("native-source-seam")).toBeTruthy();expect(mock.source).toMatchObject({locationAuthority:"external-viewer",allowConditionalSdkPlane:true});
    expect(mock.source?.plan).toBeUndefined();expect(mock.source?.createNativeHandoff).toBeUndefined();
    receive(command("pull",{pullId:"pull",pullSequence:1}));const fixture=nativeProviderFixture();
    act(()=>mock.source!.onEvent!(fixture.nativeEvent,fixture.diagnostic as unknown as Parameters<NonNullable<ArcoreIndoorSessionProps["onEvent"]>>[1]));
    expect(mock.scripts.at(-1)).toContain("MessageEvent");expect(mock.scripts.at(-1)).toContain("1000000001");
  });
  it("uses ordinary web sign-in without a provider and returns to the trusted walkthrough",()=>{
    render(createElement(NativeViewerHost,{viewerUrl:url,ownerId:"owner",walkthroughId:"walk"}));load("https://viewer.test/auth");
    expect(descriptor()).toBeNull();receive(command("start"),"https://viewer.test/auth");expect(screen.queryByTestId("native-source-seam")).toBeNull();
    const old=mock.web!;fireEvent.click(screen.getByRole("button",{name:/Open walkthrough/}));load();
    expect(descriptor()).toMatchObject({ownerId:"owner",walkthroughId:"walk"});expect(mock.web!.source).toEqual({uri:url});
    const n=mock.scripts.length;act(()=>old.onMessage!({nativeEvent:{data:JSON.stringify(command("start")),url}} as MessageEvent));
    expect(mock.scripts).toHaveLength(n);expect(screen.queryByTestId("native-source-seam")).toBeNull();
  });
  it("retires the native source on background and never automatically restarts it",()=>{
    render(createElement(NativeViewerHost,{viewerUrl:url,ownerId:"owner",walkthroughId:"walk"}));load();receive(command("start"));const old=mock.source!;
    act(()=>mock.listeners.forEach(fn=>fn("background")));expect(screen.queryByTestId("native-source-seam")).toBeNull();expect(descriptor()).toBeNull();
    act(()=>mock.listeners.forEach(fn=>fn("active")));expect(screen.queryByTestId("native-source-seam")).toBeNull();
    const count=mock.scripts.length,fixture=nativeProviderFixture();act(()=>old.onEvent!(fixture.nativeEvent,null));expect(mock.scripts).toHaveLength(count);
  });
  it("readonly mode never advertises or mounts a provider, including stale prior callbacks",()=>{
    const view=render(createElement(NativeViewerHost,{viewerUrl:url,ownerId:"owner",walkthroughId:"walk"}));load();receive(command("start"));const old=mock.source!;
    view.rerender(createElement(NativeViewerHost,{viewerUrl:url,ownerId:"owner",walkthroughId:"walk",readOnly:true}));load();
    expect(descriptor()).toBeNull();expect(screen.queryByTestId("native-source-seam")).toBeNull();
    const count=mock.scripts.length;act(()=>old.onClose());expect(mock.scripts).toHaveLength(count);
  });
  it("preserves a live source through same-walkthrough SPA page/hash changes and retires another route",()=>{
    render(createElement(NativeViewerHost,{viewerUrl:url,ownerId:"owner",walkthroughId:"walk"}));load();receive(command("start"));
    const source=mock.source!, nonce=descriptor()!.navigationNonce;
    type Navigation=Parameters<NonNullable<WebViewProps["onNavigationStateChange"]>>[0];
    act(()=>mock.web!.onNavigationStateChange!({url:`${url}?page=2#plan`,loading:false} as Navigation));
    expect(screen.getByTestId("native-source-seam")).toBeTruthy();expect(mock.source).toBe(source);
    expect(descriptor()!.navigationNonce).toBe(nonce);
    receive(command("pull",{pullId:"page-two",pullSequence:1}),`${url}?page=2#plan`);
    const fixture=nativeProviderFixture();act(()=>source.onEvent!(fixture.nativeEvent,fixture.diagnostic as unknown as Parameters<NonNullable<ArcoreIndoorSessionProps["onEvent"]>>[1]));
    expect(mock.scripts.at(-1)).toContain("page-two");
    act(()=>mock.web!.onNavigationStateChange!({url:"https://viewer.test/walkthroughs/other",loading:false} as Navigation));
    expect(screen.queryByTestId("native-source-seam")).toBeNull();
    const count=mock.scripts.length;act(()=>source.onEvent!(fixture.nativeEvent,null));expect(mock.scripts).toHaveLength(count);
  });
  it("retires on a foreign SPA message URL even before its navigation callback",()=>{
    render(createElement(NativeViewerHost,{viewerUrl:url,ownerId:"owner",walkthroughId:"walk"}));load();receive(command("start"));
    receive(command("stop"),"https://viewer.test/walkthroughs/other");
    expect(screen.queryByTestId("native-source-seam")).toBeNull();
  });
  it("removes the descriptor during same-document auth navigation and requires a fresh request on return",()=>{
    render(createElement(NativeViewerHost,{viewerUrl:url,ownerId:"owner",walkthroughId:"walk"}));load();receive(command("start"));const nonce=descriptor()!.navigationNonce;
    type Navigation=Parameters<NonNullable<WebViewProps["onNavigationStateChange"]>>[0];
    act(()=>mock.web!.onNavigationStateChange!({url:"https://viewer.test/auth",loading:false} as Navigation));
    expect(screen.queryByTestId("native-source-seam")).toBeNull();expect(descriptor()).toBeNull();
    act(()=>mock.web!.onNavigationStateChange!({url,loading:false} as Navigation));
    expect(descriptor()!.navigationNonce).not.toBe(nonce);expect(screen.queryByTestId("native-source-seam")).toBeNull();
    receive(command("start"));expect(screen.getByTestId("native-source-seam")).toBeTruthy();
  });
  it("routes all schemes through the explicit HTTPS policy instead of automatic external linking",()=>{
    render(createElement(NativeViewerHost,{viewerUrl:url,ownerId:"owner",walkthroughId:"walk"}));load();
    expect(mock.web!.originWhitelist).toEqual(["*"]);expect(mock.web!.allowFileAccess).toBe(false);expect(mock.web!.mediaCapturePermissionGrantType).toBe("deny");
    type Request=Parameters<NonNullable<WebViewProps["onShouldStartLoadWithRequest"]>>[0];
    expect(mock.web!.onShouldStartLoadWithRequest!({url:"file:///private/plan.pdf",isTopFrame:true} as Request)).toBe(false);
    expect(mock.web!.onShouldStartLoadWithRequest!({url:"https://foreign.test",isTopFrame:true} as Request)).toBe(false);
    expect(mock.web!.onShouldStartLoadWithRequest!({url:"https://viewer.test/auth",isTopFrame:true} as Request)).toBe(true);
  });
  it("passes a separate request-scoped auxiliary callback and rejects it after readOnly retirement",()=>{let port:NativeViewerProviderPortProps|null=null;const ui=render(createElement(NativeViewerHost,{viewerUrl:url,ownerId:"owner",walkthroughId:"walk",renderProvider:p=>{port=p;return null;}}));load();receive(command("start"));const current=port! as NativeViewerProviderPortProps;expect(current.onAuxiliary).toBeTypeOf("function");receive({...command("credit",{creditId:"aux-credit",creditSequence:1}),schema:"walkthu-native-auxiliary/v1"});act(()=>current.onAuxiliary!(nativeAuxiliaryFixture(current.request.requestId)));expect(mock.scripts.at(-1)).toContain("walkthu-native-auxiliary/v1");ui.rerender(createElement(NativeViewerHost,{viewerUrl:url,ownerId:"owner",walkthroughId:"walk",readOnly:true}));load();const count=mock.scripts.length;act(()=>current.onAuxiliary!(nativeAuxiliaryFixture(current.request.requestId,1)));expect(mock.scripts).toHaveLength(count);});

});

it("forwards request-scoped absence without replacing the manual web viewer",()=>{
  let port:NativeViewerProviderPortProps|null=null;
  render(createElement(NativeViewerHost,{viewerUrl:url,ownerId:"owner",walkthroughId:"walk",renderProvider:p=>{port=p;return null;}}));
  load();receive(command("start"));const old=port! as NativeViewerProviderPortProps;
  act(()=>old.onUnavailable?.());
  const packets:Record<string,unknown>[]=[];
  const nativeWindow={dispatchEvent:(event:{data:string})=>packets.push(JSON.parse(event.data) as Record<string,unknown>)};
  for(const script of mock.scripts.filter(s=>s.startsWith("window.dispatchEvent("))){
    runInNewContext(script,{window:nativeWindow,MessageEvent:class {constructor(_type:string,options:{data:string}){Object.assign(this,options);}}});
  }
  expect(packets.filter(packet=>packet.state==="unsupported")).toEqual([
    expect.objectContaining({...old.request,kind:"ready",state:"unsupported",reason:"native-provider-capabilities-unavailable"}),
  ]);
  expect(screen.getByTestId("real-host-webview-seam")).toBeTruthy();expect(mock.web!.source).toEqual({uri:url});
  receive(command("start",{requestId:"replacement-available"}));const count=mock.scripts.length;
  act(()=>old.onUnavailable?.());expect(mock.scripts).toHaveLength(count);
});
it("rejects stale absence after readonly navigation without altering the viewer",()=>{
  let port:NativeViewerProviderPortProps|null=null;const custom=(p:NativeViewerProviderPortProps)=>{port=p;return null;};
  const ui=render(createElement(NativeViewerHost,{viewerUrl:url,ownerId:"owner",walkthroughId:"walk",renderProvider:custom}));
  load();receive(command("start"));const old=port! as NativeViewerProviderPortProps;
  ui.rerender(createElement(NativeViewerHost,{viewerUrl:url,ownerId:"owner",walkthroughId:"walk",readOnly:true,renderProvider:custom}));load();
  const count=mock.scripts.length;act(()=>old.onUnavailable?.());expect(mock.scripts).toHaveLength(count);
  expect(descriptor()).toBeNull();expect(screen.getByTestId("real-host-webview-seam")).toBeTruthy();
});
