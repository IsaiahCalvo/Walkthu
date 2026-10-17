import { IndoorTrackingEngine } from "@walkthrough/shared";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { createNativeViewerProvider, type NativeViewerProviderEvent } from "../../../../web/src/components/viewer/indoor-tracking/native-provider";
import { basaltViewerFixture } from "../../../../web/src/components/viewer/indoor-tracking/native-provider-basalt-fixture";
import { nativeProviderFixture } from "../../../../web/src/components/viewer/indoor-tracking/native-provider-fixture";
import { NativeViewerHostBridge, type NativeViewerRequest } from "./NativeViewerHostBridge";

const url="https://viewer.test/walkthroughs/walk";
function harness(readOnly=false, providerPortAvailable=true) {
  let nonce=0, now=20, fault=false, listener: (data: unknown,origin: string)=>void=()=>{}, tick=()=>{};
  const requests: (NativeViewerRequest|null)[]=[], events:NativeViewerProviderEvent[]=[], scripts:string[]=[];
  const nativeWindow: Record<string,unknown>={ dispatchEvent:(event:{data:unknown;origin:string})=>listener(event.data,event.origin) };
  function inject(script:string) { if(fault)throw new Error("authored WebView transport failure");scripts.push(script); runInNewContext(script,{window:nativeWindow,MessageEvent:class {constructor(_type:string,props:unknown){Object.assign(this,props);}}}); }
  const host=new NativeViewerHostBridge({viewerUrl:url,ownerId:"owner",walkthroughId:"walk",readOnly,providerPortAvailable,
    nonce:()=>`native-navigation-000000000000000000000-${++nonce}`,inject,onRequest:r=>requests.push(r)});
  host.beginNavigation(url); inject(host.loaded(url)!);
  const sent:Record<string,unknown>[]=[];
  const client=createNativeViewerProvider({scope:{ownerId:"owner",walkthroughId:"walk"},webSessionId:"web",nowSessionMs:()=>now,canReceive:()=>!readOnly,
    onEvent:e=>events.push(e),environment:{origin:"https://viewer.test",pathname:"/walkthroughs/walk",secureContext:true,
      descriptor:()=>nativeWindow.__WALKTHU_NATIVE_VIEWER_V1__,visible:()=>true,id:()=>`web-id-${++nonce}`,
      send:text=>{sent.push(JSON.parse(text));host.receive(text,url);},listen:fn=>{listener=fn;return()=>{listener=()=>{};};},repeat:fn=>{tick=fn;return()=>{};}}});
  return {host,client,requests,events,scripts,sent,nativeWindow,inject,tick:()=>tick(),now:(n:number)=>{now=n;},fault:()=>{fault=true;}};
}

describe("native WebView host (authored source/transport seam)",()=>{
  it("exchanges actual injection scripts with the web provider and preserves exact native data",async()=>{
    const h=harness();await h.client.start();const request=h.requests.at(-1)!;
    expect(request.ownerId).toBe("owner");const source=nativeProviderFixture();
    expect(h.host.publish(request,source.nativeEvent,source.diagnostic)).toBe(true);
    expect(h.events.at(-1)?.nativeViewer.sourceEvent).toEqual(source.nativeEvent);
    expect(h.events.at(-1)?.nativeViewer.diagnostic).toEqual(source.diagnostic);
    expect(h.events.at(-1)?.clock).toMatchObject({semantics:"receipt-only",mappedSessionMs:null,mappingErrorMs:null});
    expect(h.host.publish(request,nativeProviderFixture(2,2).nativeEvent,source.diagnostic)).toBe(false);
    h.client.dispose();h.host.dispose();
  });
  it("forwards a pulled OSS candidate with exact native source provenance and backend world",async()=>{
    const h=harness();await h.client.start();const request=h.requests.at(-1)!,source=basaltViewerFixture();
    expect(h.host.publish(request,source.nativeEvent,source.diagnostic)).toBe(true);
    expect(h.events.at(-1)?.nativeViewer.sourceEvent).toEqual(source.nativeEvent);expect(h.events.at(-1)?.nativeViewer.diagnostic).toEqual(source.diagnostic);
    expect(h.events.at(-1)).toMatchObject({kind:"provider-pose",pose:{frameEpoch:"backend-frame-one",providerId:"basalt-observer-conditional"},clock:{semantics:"receipt-only",mappedSessionMs:null}});
    h.client.dispose();h.host.dispose();
  });
  it("never buffers a native pose without a current pull or invents a native lease",()=>{
    const h=harness();const descriptor=h.nativeWindow.__WALKTHU_NATIVE_VIEWER_V1__ as Record<string,unknown>;
    h.host.receive(JSON.stringify({...descriptor,kind:"start",requestId:"request",webSessionId:"web"}),url);
    const r=h.requests.at(-1)!;const source=nativeProviderFixture();
    expect(h.host.publish(r,source.nativeEvent,source.diagnostic)).toBe(false);
    expect("startReserved" in h.host).toBe(false);expect("start" in h.host).toBe(false);h.host.dispose();h.client.dispose();
  });
  it.each(["ownerId","walkthroughId","navigationNonce"])("does not mount the provider for a foreign %s",key=>{
    const h=harness();const d=h.nativeWindow.__WALKTHU_NATIVE_VIEWER_V1__ as Record<string,unknown>;
    h.host.receive(JSON.stringify({...d,kind:"start",requestId:"request",webSessionId:"web",[key]:"foreign"}),url);
    expect(h.requests).toHaveLength(0);h.host.dispose();h.client.dispose();
  });
  it("rejects http/file/external/other-walkthrough navigation and foreign message origins",()=>{
    const h=harness();
    for(const next of ["http://viewer.test/walkthroughs/walk","file:///private/plan.pdf","https://foreign.test/walkthroughs/walk","https://viewer.test/walkthroughs/other","https://viewer.test/shared/public"])
      expect(h.host.allowedNavigation(next)).toBe(false);
    const d=h.nativeWindow.__WALKTHU_NATIVE_VIEWER_V1__ as Record<string,unknown>;
    h.host.receive(JSON.stringify({...d,kind:"start",requestId:"request",webSessionId:"web"}),"https://foreign.test");
    expect(h.requests).toHaveLength(0);h.host.dispose();h.client.dispose();
  });
  it("retires navigation, background and disposed callbacks, requiring a fresh explicit start",async()=>{
    const h=harness();await h.client.start();const old=h.requests.at(-1)!;const source=nativeProviderFixture();
    h.host.setAppActive(false);expect(h.requests.at(-1)).toBeNull();expect(h.client.isRunning()).toBe(false);
    h.host.setAppActive(true);expect(h.client.isRunning()).toBe(false);
    expect(h.host.publish(old,source.nativeEvent,source.diagnostic)).toBe(false);
    await h.client.start();const next=h.requests.at(-1)!;expect(next.navigationNonce).not.toBe(old.navigationNonce);
    h.host.beginNavigation(url);expect(h.host.publish(next,source.nativeEvent,source.diagnostic)).toBe(false);
    h.host.dispose();expect(h.host.publish(next,source.nativeEvent,source.diagnostic)).toBe(false);h.client.dispose();
  });
  it("ignores old-request closes/stops after a new request and rejects a retired start replay",async()=>{
    const h=harness();await h.client.start();const old=h.requests.at(-1)!;
    await h.client.stop();await h.client.start();const next=h.requests.at(-1)!;
    h.host.close(old);h.host.receive(JSON.stringify({...old,kind:"stop"}),url);h.host.receive(JSON.stringify({...old,kind:"start"}),url);
    expect(h.requests.at(-1)).toBe(next);h.host.dispose();h.client.dispose();
  });
  it("does not forward native map fixes, arbitrary bytes or qualified-position claims",async()=>{
    const h=harness();await h.client.start();const r=h.requests.at(-1)!;const source=nativeProviderFixture();
    expect(h.host.publish(r,{...source.nativeEvent,kind:"tracking-control",action:"pause"},null)).toBe(false);
    expect(h.host.publish(r,source.nativeEvent,{...source.diagnostic,pixels:"x".repeat(40000)})).toBe(false);
    expect(h.events.every(e=>e.kind!=="provider-pose")).toBe(true);h.host.dispose();h.client.dispose();
  });
  it("never offers or starts provider transport in readonly or auth documents",async()=>{
    const h=harness(true);expect(h.nativeWindow.__WALKTHU_NATIVE_VIEWER_V1__).toBeNull();expect(await h.client.start()).toBe(false);
    h.host.dispose();h.client.dispose();
    const auth=harness();auth.host.beginNavigation("https://viewer.test/auth");auth.inject(auth.host.loaded("https://viewer.test/auth")!);
    expect(auth.nativeWindow.__WALKTHU_NATIVE_VIEWER_V1__).toBeNull();expect(await auth.client.start()).toBe(false);auth.host.dispose();auth.client.dispose();
  });
  it("reports unavailable provider capability without mounting a substitute",async()=>{
    const h=harness(false,false);await h.client.start();expect(h.requests.every(r=>r===null)).toBe(true);
    expect(h.client.isRunning()).toBe(false);expect(h.events.every(e=>e.kind!=="provider-pose")).toBe(true);h.host.dispose();h.client.dispose();
  });
  it("counts the whole addressed packet cap and never reports an oversized delivery as successful",async()=>{
    const h=harness();await h.client.start();const source=nativeProviderFixture(),request=h.requests.at(-1)!;
    const padding="x".repeat(32768-JSON.stringify({event:source.nativeEvent,diagnostic:source.diagnostic}).length-32);
    expect(h.host.publish(request,source.nativeEvent,{...source.diagnostic,padding})).toBe(false);
    expect(h.events.every(e=>e.kind!=="provider-pose")).toBe(true);h.client.dispose();h.host.dispose();
  });
  it("retires the mounted provider when WebView injection fails, preserving unknown delivery",async()=>{
    const h=harness();await h.client.start();const source=nativeProviderFixture(),request=h.requests.at(-1)!;h.fault();
    expect(()=>h.host.publish(request,source.nativeEvent,source.diagnostic)).not.toThrow();
    expect(h.requests.at(-1)).toBeNull();expect(h.events).toHaveLength(0);h.host.dispose();h.client.dispose();
  });
});

it("uses the existing unsupported response and retires only the current request",async()=>{
  const h=harness();await h.client.start();const r=h.requests.at(-1)!;
  expect(h.host.unavailable({...r})).toBe(false);
  expect(h.host.unavailable(r)).toBe(true);
  expect(h.client.isRunning()).toBe(false);expect(h.requests.at(-1)).toBeNull();
  expect(h.events.at(-1)).toMatchObject({kind:"signal-status",signal:"vio",status:"unsupported"});
  expect(h.events.every(e=>e.kind!=="provider-pose")).toBe(true);
  const count=h.scripts.length;expect(h.host.unavailable(r)).toBe(false);expect(h.scripts).toHaveLength(count);
  h.host.dispose();h.client.dispose();
});
it("cannot let a retired capability callback withdraw a replacement request",async()=>{
  const h=harness();await h.client.start();const old=h.requests.at(-1)!;
  await h.client.stop();await h.client.start();const current=h.requests.at(-1)!;const count=h.scripts.length;
  expect(h.host.unavailable(old)).toBe(false);expect(h.scripts).toHaveLength(count);
  expect(h.requests.at(-1)).toBe(current);expect(h.client.isRunning()).toBe(true);
  h.host.dispose();h.client.dispose();
});
it.each(["navigation","background","dispose"])("ignores capability absence after %s retirement",async kind=>{
  const h=harness();await h.client.start();const r=h.requests.at(-1)!;
  if(kind==="navigation")h.host.beginNavigation("https://viewer.test/auth");
  else if(kind==="background")h.host.setAppActive(false);else h.host.dispose();
  const count=h.scripts.length;expect(h.host.unavailable(r)).toBe(false);expect(h.scripts).toHaveLength(count);
  expect(h.client.isRunning()).toBe(false);h.host.dispose();h.client.dispose();
});
it("does not report successful unsupported delivery when injection fails",async()=>{
  const h=harness();await h.client.start();const r=h.requests.at(-1)!;h.fault();
  expect(h.host.unavailable(r)).toBe(false);expect(h.requests.at(-1)).toBeNull();
  expect(h.events.every(e=>e.kind!=="provider-pose")).toBe(true);h.host.dispose();h.client.dispose();
});
it("keeps the real engine's manual fix when native capability is unsupported",async()=>{
  const h=harness(),engine=new IndoorTrackingEngine("manual-viewer");
  const clock={id:"web-receipt",epoch:"manual-viewer",value:0,unit:"ms" as const,semantics:"receipt-only" as const,mappedSessionMs:null,mappingErrorMs:null};
  engine.accept({eventId:"manual-asset",receivedSessionMs:0,clock,kind:"plan-asset-current",documentId:"doc",assetId:"asset"});
  expect(engine.accept({eventId:"manual-fix",receivedSessionMs:1,clock,kind:"confirm-location",physicalFloorId:null,
    page:{documentId:"doc",assetId:"asset",pageIndex:0,xPct:.4,yPct:.6,width:1000,height:800}}).accepted).toBe(true);
  const before=engine.snapshot(1).lastConfirmedFix;
  await h.client.start();const r=h.requests.at(-1)!;expect(h.host.unavailable(r)).toBe(true);
  for(const event of h.events)engine.accept(event);
  expect(engine.snapshot(20).lastConfirmedFix).toEqual(before);
  expect(engine.snapshot(20).pageEstimate).toBeNull();expect(engine.snapshot(20).signalStatus.vio?.status).toBe("unsupported");
  h.host.dispose();h.client.dispose();
});
