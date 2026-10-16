// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { useRef, useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IndoorTrackingEngine, type IndoorTrackingEvent } from "@walkthrough/shared";
import { IndoorTrackingPanel } from "./indoor-tracking-panel";
import { basaltViewerFixture } from "./native-provider-basalt-fixture";
import { nativeProviderFixture } from "./native-provider-fixture";
import type { NativeViewerEnvironment } from "./native-provider";

const transport=vi.hoisted(()=>({sent:[] as Record<string,unknown>[],listen:null as ((data:unknown,origin:string)=>void)|null,
  serial:0,webXR:vi.fn()}));
vi.mock("./native-provider",async original=>{
  const actual=await original<typeof import("./native-provider")>();
  return {...actual,createNativeViewerProvider:(options:Parameters<typeof actual.createNativeViewerProvider>[0])=>{
    const environment:NativeViewerEnvironment={origin:"https://viewer.test",pathname:"/walkthroughs/walk",secureContext:true,
      descriptor:()=>({schema:"walkthu-native-viewer/v1",origin:"https://viewer.test",ownerId:"owner",walkthroughId:"walk",navigationNonce:"native-navigation"}),
      visible:()=>true,id:()=>`web-request-${++transport.serial}`,send:text=>transport.sent.push(JSON.parse(text)),
      listen:fn=>{transport.listen=fn;return()=>{transport.listen=null;};},repeat:fn=>{const timer=setInterval(fn,100);return()=>clearInterval(timer);}};
    return actual.createNativeViewerProvider({...options,environment});
  }};
});
vi.mock("./webxr-provider",()=>({createWebXRProvider:()=>{transport.webXR();return{start:async()=>false,stop:async()=>{},isRunning:()=>false};}}));
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();transport.sent=[];transport.listen=null;transport.serial=0;transport.webXR.mockClear();});
function Host({readOnly=false,suspended=false,asset="asset"}:{readOnly?:boolean;suspended?:boolean;asset?:string}) {
  const ref=useRef<HTMLDivElement>(null);const [fixing,setFixing]=useState(false);
  return <div ref={ref} data-testid="viewport"><div data-page-key="upload:0" data-page-source-width="1000" data-page-source-height="500" data-testid="plan"/>
    <IndoorTrackingPanel viewportRef={ref} assetIds={{upload:asset}} archiveScope={{ownerId:"owner",walkthroughId:"walk",readOnly}}
      enabled={!readOnly} suspended={suspended} fixing={fixing} onFixingChange={setFixing}/></div>;
}
function geometry(){screen.getByTestId("viewport").getBoundingClientRect=()=>new DOMRect(0,0,1200,900);screen.getByTestId("plan").getBoundingClientRect=()=>new DOMRect(0,0,1000,500);}
function response(x:number,ordinal:number,extra:Record<string,unknown>={}) {
  const start=transport.sent.findLast(row=>row.kind==="start")!,pull=transport.sent.findLast(row=>row.kind==="pull")!;
  return {...start,...pull,kind:"event",nativeSessionEpoch:"native-session",...nativeProviderFixture(x,ordinal),...extra};
}
function deliver(packet:unknown){act(()=>{transport.listen?.(JSON.stringify(packet),"https://viewer.test");vi.advanceTimersByTime(200);});}
async function start(){fireEvent.click(screen.getByRole("button",{name:/^Location/}));act(()=>vi.advanceTimersByTime(200));
  await act(async()=>{fireEvent.click(screen.getByRole("button",{name:"Native camera"}));});}
function tap(x:number){fireEvent.click(screen.getByRole("button",{name:"I am here"}));fireEvent.click(screen.getByTestId("physical-location-picker"),{clientX:x,clientY:250});act(()=>vi.advanceTimersByTime(200));}

describe("actual viewer native provider integration (authored bridge, real engine)",()=>{
  it("uses real PDF geometry and two explicit taps; incoming native poses never confirm a location",async()=>{
    vi.useFakeTimers();const accept=vi.spyOn(IndoorTrackingEngine.prototype,"accept");render(<Host/>);geometry();await start();
    deliver(response(1,1));expect(transport.webXR).not.toHaveBeenCalled();
    expect(screen.getByText("Experimental native camera motion connected.")).toBeInTheDocument();
    const fixes=()=>accept.mock.calls.map(([event])=>event as IndoorTrackingEvent).filter(event=>event.kind==="confirm-location");
    expect(fixes()).toHaveLength(0);tap(100);expect(fixes()).toHaveLength(1);
    expect(fixes()[0]).toMatchObject({page:{documentId:"upload",assetId:"asset",width:1000,height:500,xPct:.1,yPct:.5}});
    deliver(response(3,2));tap(300);expect(fixes()).toHaveLength(2);deliver(response(4,3));
    const marker=screen.getByLabelText("Experimental estimated location");
    expect(parseFloat(marker.style.left)).toBeCloseTo(400,8);expect(parseFloat(marker.style.top)).toBeCloseTo(250,8);
    expect(accept.mock.calls.map(([event])=>event as IndoorTrackingEvent).some(event=>event.kind==="provider-pose" && "nativeViewer" in event)).toBe(true);
  });
  it("renders only a fresh registered Movement estimate and clears loss/fix/stale state",async()=>{
    vi.useFakeTimers();render(<Host/>);geometry();await start();
    deliver(response(1,1));tap(100);deliver(response(3,2));tap(300);
    expect(screen.queryByRole("img",{name:"Movement estimate"})).toBeNull();
    deliver(response(4,3));expect(screen.queryByRole("img",{name:"Movement estimate"})).toBeNull();
    deliver(response(5,4));const arrow=screen.getByRole("img",{name:"Movement estimate"});
    expect(arrow).toHaveAttribute("title","Conditional device translation · accuracy unknown");
    expect(arrow.querySelector("svg")).toHaveStyle({transform:"rotate(0deg)"});
    screen.getByTestId("plan").getBoundingClientRect=()=>new DOMRect(0,-100,1000,500);
    act(()=>vi.advanceTimersByTime(200));expect(screen.getByRole("img",{name:"Movement estimate"}).style.top).toBe("150px");
    screen.getByTestId("plan").dataset.pageKey="upload:1";act(()=>vi.advanceTimersByTime(200));
    expect(screen.queryByRole("img",{name:"Movement estimate"})).toBeNull();
    screen.getByTestId("plan").dataset.pageKey="upload:0";act(()=>vi.advanceTimersByTime(200));
    expect(screen.getByRole("img",{name:"Movement estimate"})).toBeInTheDocument();
    const active=transport.sent.findLast(row=>row.kind==="start")!;
    deliver({...active,kind:"loss",reason:"authored-source-loss"});
    expect(screen.queryByRole("img",{name:"Movement estimate"})).toBeNull();
    deliver(response(6,5));deliver(response(7,6));
    // A loss invalidates the engine registration. Fresh directions alone cannot restore an arrow.
    expect(screen.queryByRole("img",{name:"Movement estimate"})).toBeNull();
  });
  it("hides movement immediately on pause or a new fix",async()=>{
    vi.useFakeTimers();render(<Host/>);geometry();await start();
    deliver(response(1,1));tap(100);deliver(response(3,2));tap(300);deliver(response(4,3));deliver(response(5,4));
    expect(screen.getByRole("img",{name:"Movement estimate"})).toBeInTheDocument();
    tap(500);expect(screen.queryByRole("img",{name:"Movement estimate"})).toBeNull();
    deliver(response(6,5));deliver(response(7,6));expect(screen.getByRole("img",{name:"Movement estimate"})).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button",{name:"Pause"}));expect(screen.queryByRole("img",{name:"Movement estimate"})).toBeNull();
  });
  it("expires the arrow and keeps pull-expiry registration loss until explicit reconfirmation",async()=>{
    vi.useFakeTimers();render(<Host/>);geometry();await start();
    deliver(response(1,1));tap(100);deliver(response(3,2));tap(300);deliver(response(4,3));deliver(response(5,4));
    expect(screen.getByRole("img",{name:"Movement estimate"})).toBeInTheDocument();
    act(()=>vi.advanceTimersByTime(1200));expect(screen.queryByRole("img",{name:"Movement estimate"})).toBeNull();
    deliver(response(6,5));deliver(response(7,6));expect(screen.queryByRole("img",{name:"Movement estimate"})).toBeNull();
  });
  it("registers conditional OSS translation on the real plan and loses registration on a worker-world reset",async()=>{
    vi.useFakeTimers();const accept=vi.spyOn(IndoorTrackingEngine.prototype,"accept");render(<Host/>);geometry();await start();
    const packet=(fixture:ReturnType<typeof basaltViewerFixture>)=>response(0,1,fixture);
    deliver(packet(basaltViewerFixture(1,1)));expect(screen.getByText("Experimental native camera motion connected.")).toBeInTheDocument();
    expect(accept.mock.calls.map(([event])=>event as IndoorTrackingEvent).filter(e=>e.kind==="confirm-location")).toHaveLength(0);
    tap(100);deliver(packet(basaltViewerFixture(3,2)));tap(300);deliver(packet(basaltViewerFixture(4,3)));
    expect(parseFloat(screen.getByLabelText("Experimental estimated location").style.left)).toBeCloseTo(400,8);
    const reset=basaltViewerFixture(5,4);reset.diagnostic.raw.worldEpoch="new-worker-world";reset.diagnostic.raw.frameEpoch="new-backend-frame";
    if(reset.nativeEvent.kind!=="provider-pose")throw new Error("fixture");reset.nativeEvent.pose.frameEpoch="new-backend-frame";
    deliver(packet(reset));expect(screen.queryByLabelText("Experimental estimated location")).toBeNull();
    await act(async()=>fireEvent.click(screen.getByRole("button",{name:"Native camera"})));
    const after=basaltViewerFixture(6,5);after.diagnostic.raw.worldEpoch="new-worker-world";after.diagnostic.raw.frameEpoch="new-backend-frame";
    if(after.nativeEvent.kind!=="provider-pose")throw new Error("fixture");after.nativeEvent.pose.frameEpoch="new-backend-frame";
    deliver(packet(after));expect(screen.queryByLabelText("Experimental estimated location")).toBeNull();
    expect(screen.getByText("Confirm where you are to align camera motion.")).toBeInTheDocument();
  });
  it("pauses/stops native delivery and requires a fresh request after resume",async()=>{
    vi.useFakeTimers();render(<Host/>);geometry();await start();deliver(response(1,1));const old=response(2,2);
    fireEvent.click(screen.getByRole("button",{name:"Pause"}));act(()=>vi.advanceTimersByTime(200));
    expect(transport.sent.at(-1)?.kind).toBe("stop");deliver(old);
    fireEvent.click(screen.getByRole("button",{name:"Resume"}));act(()=>vi.advanceTimersByTime(200));
    await act(async()=>fireEvent.click(screen.getByRole("button",{name:"Native camera"})));
    const starts=transport.sent.filter(row=>row.kind==="start");expect(starts).toHaveLength(2);expect(starts[0].requestId).not.toBe(starts[1].requestId);
  });
  it("suspension/readonly/asset revision do not emit a fix or restore a retired pose",async()=>{
    vi.useFakeTimers();const accept=vi.spyOn(IndoorTrackingEngine.prototype,"accept");const view=render(<Host/>);geometry();await start();deliver(response(1,1));
    const events=()=>accept.mock.calls.map(([event])=>event as IndoorTrackingEvent);
    const old=response(2,2),before=events().filter(event=>event.kind==="provider-pose" && event.pose.tracking==="tracking").length;
    view.rerender(<Host suspended/>);deliver(old);expect(transport.sent.at(-1)?.kind).toBe("stop");
    view.rerender(<Host asset="revision"/>);view.rerender(<Host asset="revision" readOnly/>);deliver(old);
    expect(events().filter(event=>event.kind==="confirm-location")).toHaveLength(0);
    expect(events().filter(event=>event.kind==="provider-pose" && event.pose.tracking==="tracking")).toHaveLength(before);
    expect(screen.queryByLabelText("Experimental estimated location")).not.toBeInTheDocument();
  });
  it("never discovers or starts a provider from a readonly public viewer",()=>{
    vi.useFakeTimers();render(<Host readOnly/>);act(()=>vi.advanceTimersByTime(1000));expect(transport.sent).toHaveLength(0);expect(transport.listen).toBeNull();
  });
});
