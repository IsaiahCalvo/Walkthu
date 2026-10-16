// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { useRef, useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IndoorSessionJournal, IndoorTrackingEngine, type IndoorTrackingEvent } from "@walkthrough/shared";
import { IndoorTrackingPanel } from "./indoor-tracking-panel";
import { basaltViewerFixture } from "./native-provider-basalt-fixture";
import { nativeAuxiliaryFixture } from "./native-auxiliary-fixture";
import { nativeProviderFixture } from "./native-provider-fixture";
import { originalFlowViewerFixture } from "./native-provider-original-flow-fixture";
import type { NativeViewerEnvironment } from "./native-provider";
import { useViewerPageLinks } from "../page-links/use-viewer-page-links";
import type { FloorRecord } from "@/lib/walkthroughs";
import type { SheetEntry } from "../floor-rail-model";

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
function Host({readOnly=false,enabled=true,suspended=false,asset="asset"}:{readOnly?:boolean;enabled?:boolean;suspended?:boolean;asset?:string}) {
  const ref=useRef<HTMLDivElement>(null);const [fixing,setFixing]=useState(false);
  return <div ref={ref} data-testid="viewport"><div data-page-key="upload:0" data-page-source-width="1000" data-page-source-height="500" data-testid="plan"/>
    <IndoorTrackingPanel viewportRef={ref} assetIds={{upload:asset}} archiveScope={{ownerId:"owner",walkthroughId:"walk",readOnly}}
      enabled={enabled&&!readOnly} suspended={suspended} fixing={fixing} onFixingChange={setFixing}/></div>;
}
const floors:FloorRecord[]=[{id:"upload",name:"Plan",level_index:0,active_asset_id:"asset",floor_assets:[{
  id:"asset",kind:"floor_plan",format:"pdf",storage_path:"authored/plan.pdf",original_filename:"plan.pdf",
  width:null,height:null,signedUrl:"https://viewer.test/authored-plan.pdf"}]}];
const sheets:SheetEntry[]=[0,1].map(pageIndex=>({key:`upload:${pageIndex}`,floorId:"upload",pageIndex,
  sheetNumber:pageIndex+1,title:`Sheet ${pageIndex+1}`,nodeCount:0,thumbnailHint:"PDF",assetFormat:"pdf",signedUrl:floors[0].floor_assets[0].signedUrl}));
function PageLinkHost(){
  const ref=useRef<HTMLDivElement>(null);const[fixing,setFixing]=useState(false),[open,setOpen]=useState(false);
  const links=useViewerPageLinks({walkthroughId:"walk",ownerId:"owner",sheets,floors,sourceKey:"upload:0",
    enabled:true,open,setOpen,viewportRef:ref,cancelNavigation:()=>{},captureView:()=>()=>{},
    pdfPageCounts:{upload:2},pdfMetadataAssets:{upload:"asset"}});
  return <div ref={ref} data-testid="viewport"><div data-page-key="upload:0" data-page-source-width="1000" data-page-source-height="500" data-testid="plan"/>
    <button onClick={()=>links.active?links.exit():links.enter()}>{links.active?"Exit Link":"Link"}</button>
    {links.active&&<><button onClick={()=>links.navigate("upload:1")}>Browse linked sheet</button><output aria-label="Linked sheet">{links.currentKey}</output></>}
    <IndoorTrackingPanel viewportRef={ref} assetIds={links.assetIds} archiveScope={{ownerId:"owner",walkthroughId:"walk",readOnly:false}}
      enabled suspended={links.active} fixing={fixing} onFixingChange={setFixing}/></div>;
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
  it("distinguishes a saved entrance tap from a current native camera anchor",async()=>{
    vi.useFakeTimers();const accept=vi.spyOn(IndoorTrackingEngine.prototype,"accept");render(<Host/>);geometry();await start();
    tap(100);
    expect(screen.getByRole("status")).toHaveTextContent("Location saved. Camera alignment is waiting.");
    expect(screen.queryByLabelText("Experimental estimated location")).toBeNull();
    deliver(response(1,1));
    expect(screen.getByRole("status")).toHaveTextContent("Camera motion ready. Confirm where you are now.");
    expect(screen.queryByLabelText("Experimental estimated location")).toBeNull();
    tap(200);
    expect(screen.getByRole("status")).toHaveTextContent("Move, then confirm a second position on the same page.");
    deliver(response(3,2));tap(400);
    expect(screen.getByRole("status")).toHaveTextContent("accuracy unknown");
    expect(screen.getByLabelText("Experimental estimated location")).toBeInTheDocument();
    const fixes=accept.mock.calls.map(([event])=>event as IndoorTrackingEvent).filter(event=>event.kind==="confirm-location");
    expect(fixes).toHaveLength(3);
    expect(transport.sent.filter(row=>row.kind==="start")).toHaveLength(1);
  });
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
    expect(screen.getByText("Camera motion ready. Confirm where you are now.")).toBeInTheDocument();
  });
  it("pauses/stops native delivery and requires a fresh request after resume",async()=>{
    vi.useFakeTimers();render(<Host/>);geometry();await start();deliver(response(1,1));const old=response(2,2);
    fireEvent.click(screen.getByRole("button",{name:"Pause"}));act(()=>vi.advanceTimersByTime(200));
    expect(transport.sent.at(-1)?.kind).toBe("stop");deliver(old);
    fireEvent.click(screen.getByRole("button",{name:"Resume"}));act(()=>vi.advanceTimersByTime(200));
    await act(async()=>fireEvent.click(screen.getByRole("button",{name:"Native camera"})));
    const starts=transport.sent.filter(row=>row.kind==="start");expect(starts).toHaveLength(2);expect(starts[0].requestId).not.toBe(starts[1].requestId);
  });
  it("page-link focus cancels a pending tap but keeps native ingress, request and physical registration",async()=>{
    vi.useFakeTimers();const accept=vi.spyOn(IndoorTrackingEngine.prototype,"accept"),append=vi.spyOn(IndoorSessionJournal.prototype,"append");render(<PageLinkHost/>);geometry();await start();
    deliver(response(1,1));tap(100);deliver(response(3,2));tap(300);deliver(response(4,3));
    expect(parseFloat(screen.getByLabelText("Experimental estimated location").style.left)).toBeCloseTo(400,8);
    fireEvent.click(screen.getByRole("button",{name:"I am here"}));
    expect(screen.getByTestId("physical-location-picker")).toBeInTheDocument();
    const starts=transport.sent.filter(row=>row.kind==="start"),request=starts[0].requestId;
    fireEvent.click(screen.getByRole("button",{name:"Link"}));
    expect(screen.queryByRole("region",{name:"Indoor location"})).toBeNull();expect(screen.queryByTestId("physical-location-picker")).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Browse linked sheet"}));expect(screen.getByLabelText("Linked sheet")).toHaveTextContent("upload:1");
    deliver(response(5,4));deliver(response(6,5));
    expect(transport.sent.filter(row=>row.kind==="stop")).toHaveLength(0);
    expect(transport.sent.filter(row=>row.kind==="start")).toHaveLength(1);expect(transport.sent.findLast(row=>row.kind==="pull")?.requestId).toBe(request);
    const events=()=>accept.mock.calls.map(([event])=>event as IndoorTrackingEvent);
    expect(events().filter(event=>event.kind==="provider-pose"&&event.pose.tracking==="tracking")).toHaveLength(5);
    expect(append.mock.calls.map(([event])=>event as IndoorTrackingEvent).filter(event=>event.kind==="provider-pose"&&event.pose.tracking==="tracking")).toHaveLength(5);
    expect(events().filter(event=>event.kind==="confirm-location")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button",{name:"Exit Link"}));
    expect(screen.queryByTestId("physical-location-picker")).toBeNull();
    expect(parseFloat(screen.getByLabelText("Experimental estimated location").style.left)).toBeCloseTo(600,8);
    const latestFix=events().filter(event=>event.kind==="confirm-location").at(-1);
    expect(latestFix).toMatchObject({page:{pageIndex:0,xPct:.3}});
  });
  it("recognizes the OriginalFlow source as experimental native camera motion",async()=>{
    vi.useFakeTimers();render(<Host/>);geometry();await start();
    deliver(response(0,1,originalFlowViewerFixture(1,1)));
    expect(screen.getByText("Experimental native camera motion connected.")).toBeInTheDocument();
    expect(screen.queryByText("Camera position is currently unknown.")).toBeNull();
  });
  it("readonly and asset revision do not emit a fix or restore a retired pose",async()=>{
    vi.useFakeTimers();const accept=vi.spyOn(IndoorTrackingEngine.prototype,"accept");const view=render(<Host/>);geometry();await start();deliver(response(1,1));
    const events=()=>accept.mock.calls.map(([event])=>event as IndoorTrackingEvent);
    const old=response(2,2),before=events().filter(event=>event.kind==="provider-pose" && event.pose.tracking==="tracking").length;
    view.rerender(<Host asset="revision"/>);view.rerender(<Host asset="revision" readOnly/>);deliver(old);
    expect(transport.sent.at(-1)?.kind).toBe("stop");
    expect(events().filter(event=>event.kind==="confirm-location")).toHaveLength(0);
    expect(events().filter(event=>event.kind==="provider-pose" && event.pose.tracking==="tracking")).toHaveLength(before);
    expect(screen.queryByLabelText("Experimental estimated location")).not.toBeInTheDocument();
  });
  it.each(["disabled","readonly","unmounted"] as const)("still retires native delivery when %s during page-link focus",async reason=>{
    vi.useFakeTimers();const accept=vi.spyOn(IndoorTrackingEngine.prototype,"accept");const view=render(<Host/>);geometry();await start();deliver(response(1,1));
    view.rerender(<Host suspended/>);const late=response(2,2);
    const events=()=>accept.mock.calls.map(([event])=>event as IndoorTrackingEvent);
    const before=events().filter(event=>event.kind==="provider-pose"&&event.pose.tracking==="tracking").length;
    if(reason==="unmounted")view.unmount();else view.rerender(<Host suspended enabled={reason!=="disabled"} readOnly={reason==="readonly"}/>);
    expect(transport.sent.at(-1)?.kind).toBe("stop");deliver(late);
    expect(events().filter(event=>event.kind==="provider-pose"&&event.pose.tracking==="tracking")).toHaveLength(before);
  });
  it("never discovers or starts a provider from a readonly public viewer",()=>{
    vi.useFakeTimers();render(<Host readOnly/>);act(()=>vi.advanceTimersByTime(1000));expect(transport.sent).toHaveLength(0);expect(transport.listen).toBeNull();
  });
  it("Link and linked-sheet browsing preserve the same auxiliary request and raw journal ingress",async()=>{
    vi.useFakeTimers();const accept=vi.spyOn(IndoorTrackingEngine.prototype,"accept"),append=vi.spyOn(IndoorSessionJournal.prototype,"append");render(<PageLinkHost/>);geometry();await start();
    const request=transport.sent.find(row=>row.kind==="start")!;
    const auxiliary=(index:number)=>{const credit=transport.sent.findLast(row=>row.schema==="walkthu-native-auxiliary/v1"&&row.kind==="credit")!;return{...request,schema:"walkthu-native-auxiliary/v1",kind:"batch",creditId:credit.creditId,creditSequence:credit.creditSequence,nativeSessionEpoch:"native-session",delivery:nativeAuxiliaryFixture(request.requestId as string,index),transport:{dropped:0,failed:0,unknown:0}};};
    deliver(auxiliary(0));fireEvent.click(screen.getByRole("button",{name:"Link"}));fireEvent.click(screen.getByRole("button",{name:"Browse linked sheet"}));expect(screen.getByLabelText("Linked sheet")).toHaveTextContent("upload:1");deliver(auxiliary(1));fireEvent.click(screen.getByRole("button",{name:"Exit Link"}));deliver(auxiliary(2));
    expect(transport.sent.filter(row=>row.kind==="start")).toHaveLength(1);expect(transport.sent.filter(row=>row.kind==="stop")).toHaveLength(0);
    const raw=append.mock.calls.map(([event])=>event as IndoorTrackingEvent&{nativeAuxiliary?:unknown}).filter(event=>event.nativeAuxiliary);expect(raw).toHaveLength(3);expect(raw[0]).toMatchObject({kind:"native-auxiliary-batch",derivedDecisions:[{event:{kind:"pressure",clock:{value:"9007199254740993",mappedSessionMs:null,mappingErrorMs:null}}}],nativeAuxiliary:{nativeEnvelope:{sourceBatch:{sessionEpoch:"native-session"}}}});
    expect(accept.mock.calls.map(([event])=>event as IndoorTrackingEvent).filter(e=>e.kind==="confirm-location"||e.kind==="provider-pose")).toHaveLength(0);
  });

});
