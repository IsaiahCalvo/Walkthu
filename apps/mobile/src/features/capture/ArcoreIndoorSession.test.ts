// SPDX-License-Identifier: MIT
// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ArcoreNativeHandoff } from "./arcore-camera-handoff";
import type { IndoorTrackingEvent } from "@walkthrough/shared";
const host = vi.hoisted(() => ({
  available: true, active: "active", nativeBrokerAvailable: false, protocolThrows: false,
  listeners: new Set<(value:string)=>void>(), back: null as null|(()=>boolean),
  props: null as null | { onPose(e:{nativeEvent:Record<string,unknown>}):void; onPoseStatus(e:{nativeEvent:Record<string,unknown>}):void },
  permission: vi.fn(async()=>({granted:true})), prepare: vi.fn(async()=>({state:"prepared"})),
  plainStart: vi.fn(), stop: vi.fn(async()=>({state:"closing"})), poseAck: vi.fn(async()=>true), statusAck: vi.fn(async()=>true),
  reserve: vi.fn(), startReserved: vi.fn(), release: vi.fn(),
  viewReserve: vi.fn(), viewStartReserved: vi.fn(), cancelReservation: vi.fn(),
}));
vi.mock("react-native",async()=>{
  const R=await import("react"); const box=(p:{children?:React.ReactNode})=>R.createElement("div",null,p.children);
  return {View:box,Text:(p:{children?:React.ReactNode})=>R.createElement("span",null,p.children),StyleSheet:{create:<T,>(v:T)=>v},Platform:{OS:"android"},
    Pressable:(p:{children?:React.ReactNode;onPress?():void;disabled?:boolean;accessibilityRole?:string})=>R.createElement("button",{onClick:p.onPress,disabled:p.disabled,role:p.accessibilityRole},p.children),
    Linking:{openURL:vi.fn(async()=>{})},
    AppState:{get currentState(){return host.active;},addEventListener:(_n:string,fn:(v:string)=>void)=>{host.listeners.add(fn);return{remove:()=>host.listeners.delete(fn)};}},
    BackHandler:{addEventListener:(_n:string,fn:()=>boolean)=>{host.back=fn;return{remove:()=>{host.back=null;}};}},
  };
});
vi.mock("expo-camera",()=>({Camera:{requestCameraPermissionsAsync:()=>host.permission()}}));
vi.mock("expo-modules-core",()=>({requireNativeViewManager:vi.fn(),requireOptionalNativeModule:(name:string)=>
  name==="WalkthuCameraHandoff" && host.nativeBrokerAvailable ? {protocol:()=>{if(host.protocolThrows)throw new Error("authored protocol failure");return"native-checked-arcore-reservation-v1";},
    cancelReservation:host.cancelReservation,inspectReservation:()=>"closing",markUnbrokeredCameraUse:vi.fn()}:null}));
vi.mock("../../../modules/walkthu-arcore-pose",async importOriginal=>{
  const original=await importOriginal<typeof import("../../../modules/walkthu-arcore-pose")>();
  const R=await import("react");
  const Native=R.forwardRef((props:NonNullable<typeof host.props>,ref)=>{
    R.useImperativeHandle(ref,()=>({prepareService:host.prepare,start:host.plainStart,reserve:host.viewReserve,startReserved:host.viewStartReserved,
      stop:host.stop,acknowledgePose:host.poseAck,acknowledgeStatus:host.statusAck}),[]);
    R.useLayoutEffect(()=>{host.props=props;},[props]);
    return R.createElement("div",{"data-testid":"native-arcore-view"});
  });
  return{...original,getOptionalArcorePoseView:()=>host.available?Native:null};
});
import { ArcoreIndoorSession, type ArcorePlanHost } from "./ArcoreIndoorSession";
const broker = ():ArcoreNativeHandoff=>({protocol:"native-checked-arcore-reservation-v1",reserve:host.reserve,startReserved:host.startReserved,release:host.release});
const deferred=<T,>()=>{let resolve!:(v:T)=>void;const promise=new Promise<T>(r=>{resolve=r;});return{promise,resolve};};
async function start(){await screen.findByTestId("native-arcore-view");fireEvent.click(screen.getByRole("checkbox"));fireEvent.click(screen.getByRole("button",{name:"Start camera"}));await waitFor(()=>expect(host.startReserved).toHaveBeenCalledOnce());await screen.findByText("Looking for tracking.");}
const plan = (pageIndex=0):ArcorePlanHost=>({documentId:"real-authored-document",assetId:"real-authored-asset",pageIndex,width:600,height:800,physicalFloorId:"explicit-authored-level",
  pickCurrentLocation:vi.fn(async()=>({documentId:"real-authored-document",assetId:"real-authored-asset",pageIndex,width:600,height:800,xPct:.2,yPct:.3}))});
beforeEach(()=>{cleanup();vi.clearAllMocks();host.available=true;host.active="active";host.nativeBrokerAvailable=false;host.protocolThrows=false;host.listeners.clear();host.props=null;
  host.permission.mockReset().mockResolvedValue({granted:true});host.prepare.mockReset().mockResolvedValue({state:"prepared"});
  host.reserve.mockReset().mockImplementation(async(request:{ownerScope:string;requestId:string})=>({state:"reserved",reservation:{reservationId:"authored-native-reservation",...request,selectedCameraId:"camera",nativeProof:{kind:"camerax-camera-state-closed",sourceSessionEpoch:"camera-session",cameraBindingEpoch:"binding",cameraId:"camera",receiptElapsedRealtimeNs:"10000000000000000"}}}));
  host.startReserved.mockReset().mockResolvedValue({state:"started",sessionEpoch:"native-session"});host.release.mockReset().mockResolvedValue({state:"released"});
  host.viewReserve.mockReset().mockImplementation((ownerScope:string,requestId:string)=>host.reserve({ownerScope,requestId}));
  host.viewStartReserved.mockReset().mockImplementation((reservationId:string)=>host.startReserved({reservationId}));
  host.cancelReservation.mockReset().mockReturnValue("closing");
});
afterEach(cleanup);
describe("actual ARCore consumer component with authored RN/native hosts",()=>{
  it("is inert on mount and cannot bypass missing native camera proof with plain start(string)",async()=>{
    render(React.createElement(ArcoreIndoorSession,{ownerScope:"owner/walk",onClose:vi.fn()}));await screen.findByTestId("native-arcore-view");
    fireEvent.click(screen.getByRole("checkbox"));fireEvent.click(screen.getByRole("button",{name:"Start camera"}));
    expect(host.permission).not.toHaveBeenCalled();expect(host.prepare).not.toHaveBeenCalled();expect(host.plainStart).not.toHaveBeenCalled();
    expect(screen.getByText("Camera unavailable.")).toBeTruthy();
  });
  it("uses explicit consent/permission and actual native prepare plus the checked broker, never legacy start",async()=>{
    render(React.createElement(ArcoreIndoorSession,{ownerScope:"owner/walk",createNativeHandoff:broker,onClose:vi.fn()}));
    await start();expect(host.prepare).toHaveBeenCalledWith(true);expect(host.plainStart).not.toHaveBeenCalled();
  });
  it("ACKs unknown/invalid pose and status packets but never makes a pose from ACK receipt",async()=>{
    const events:IndoorTrackingEvent[]=[];render(React.createElement(ArcoreIndoorSession,{ownerScope:"owner/walk",createNativeHandoff:broker,onClose:vi.fn(),onEvent:e=>events.push(e)}));
    await start();act(()=>{host.props?.onPose({nativeEvent:{ackToken:"pose:one",sessionEpoch:"native-session"}});host.props?.onPoseStatus({nativeEvent:{ackToken:"status:one",state:"unknown",reason:"authored-failure"}});});
    expect(host.poseAck).toHaveBeenCalledWith("pose:one");expect(host.statusAck).toHaveBeenCalledWith("status:one");
    expect(events.some(e=>e.kind==="provider-pose"&&e.pose.tracking==="tracking")).toBe(false);
  });
  it("browsing a real page emits no fix; only explicit matching host map tap records its level/location",async()=>{
    const events:IndoorTrackingEvent[]=[],p=plan();const view=render(React.createElement(ArcoreIndoorSession,{ownerScope:"owner/walk",plan:p,onClose:vi.fn(),onEvent:e=>events.push(e)}));
    await screen.findByTestId("native-arcore-view");view.rerender(React.createElement(ArcoreIndoorSession,{ownerScope:"owner/walk",plan:plan(1),onClose:vi.fn(),onEvent:e=>events.push(e)}));
    expect(events.filter(e=>e.kind==="confirm-location")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button",{name:"I am here"}));await waitFor(()=>expect(events.filter(e=>e.kind==="confirm-location")).toHaveLength(1));
    expect(events.find(e=>e.kind==="confirm-location")).toMatchObject({physicalFloorId:"explicit-authored-level",page:{pageIndex:1,width:600,height:800}});
  });
  it("scope change retires unresolved permission before a stale callback can prepare/start later owner",async()=>{
    const wait=deferred<{granted:boolean}>();host.permission.mockReturnValueOnce(wait.promise);
    const view=render(React.createElement(ArcoreIndoorSession,{ownerScope:"old-owner/walk",createNativeHandoff:broker,onClose:vi.fn()}));
    await screen.findByTestId("native-arcore-view");fireEvent.click(screen.getByRole("checkbox"));fireEvent.click(screen.getByRole("button",{name:"Start camera"}));
    view.rerender(React.createElement(ArcoreIndoorSession,{ownerScope:"new-owner/walk",createNativeHandoff:broker,onClose:vi.fn()}));
    await act(async()=>{wait.resolve({granted:true});await Promise.resolve();});
    expect(host.prepare).not.toHaveBeenCalled();expect(host.startReserved).not.toHaveBeenCalled();
  });
  it("background/Android back retire source ownership without auto-resume and ACK late packets",async()=>{
    const close=vi.fn();render(React.createElement(ArcoreIndoorSession,{ownerScope:"owner/walk",createNativeHandoff:broker,onClose:close}));await start();
    act(()=>{for(const fn of host.listeners)fn("background");});expect(host.stop).toHaveBeenCalled();
    act(()=>{for(const fn of host.listeners)fn("active");host.props?.onPose({nativeEvent:{ackToken:"late:one",sessionEpoch:"native-session"}});});
    expect(host.startReserved).toHaveBeenCalledOnce();expect(host.poseAck).toHaveBeenCalledWith("late:one");
    act(()=>{host.back?.();});expect(close).toHaveBeenCalledOnce();
  });
  it("uses the real typed optional broker factory by default and never upgrades queued close to released",async()=>{
    host.nativeBrokerAvailable=true;
    render(React.createElement(ArcoreIndoorSession,{ownerScope:"owner/walk",onClose:vi.fn()}));await start();
    expect(host.viewReserve).toHaveBeenCalledWith("owner/walk","1");expect(host.viewStartReserved).toHaveBeenCalledWith("authored-native-reservation");
    expect(host.plainStart).not.toHaveBeenCalled();fireEvent.click(screen.getByRole("button",{name:"Stop"}));
    await waitFor(()=>expect(host.cancelReservation).toHaveBeenCalledWith("authored-native-reservation"));
    expect(screen.getByText("Waiting for camera release.")).toBeTruthy();
  });
  it("keeps failed native broker capability unknown without requesting camera permission",async()=>{
    host.nativeBrokerAvailable=true;host.protocolThrows=true;
    render(React.createElement(ArcoreIndoorSession,{ownerScope:"owner/walk",onClose:vi.fn()}));await screen.findByText("Camera unavailable.");
    fireEvent.click(screen.getByRole("checkbox"));fireEvent.click(screen.getByRole("button",{name:"Start camera"}));
    expect(host.permission).not.toHaveBeenCalled();expect(host.viewReserve).not.toHaveBeenCalled();
  });
  it("external viewer owns all location presentation/fixes while the actual native adapter emits conditional source evidence",async()=>{
    const events:IndoorTrackingEvent[]=[],diagnostics:unknown[]=[];
    render(React.createElement(ArcoreIndoorSession,{ownerScope:"owner/walk",createNativeHandoff:broker,locationAuthority:"external-viewer",allowConditionalSdkPlane:true,
      plan:plan(),onClose:vi.fn(),onEvent:(e,d)=>{events.push(e);diagnostics.push(d);}}));
    await screen.findByTestId("native-arcore-view");expect(events).toHaveLength(0);expect(screen.queryByRole("button",{name:"I am here"})).toBeNull();
    expect(screen.queryByText(/position unavailable/)).toBeNull();expect(screen.queryByText(/Mark your current location/)).toBeNull();
    fireEvent.click(screen.getByRole("checkbox"));fireEvent.click(screen.getByRole("button",{name:"Start camera"}));await screen.findByText("Looking for a camera signal.");
    act(()=>{host.props?.onPose({nativeEvent:nativePose()});});
    expect(screen.getByText("Camera source · conditional")).toBeTruthy();expect(screen.getByText("Conditional camera signal active.")).toBeTruthy();
    expect(events).toHaveLength(1);expect(events[0].kind).toBe("provider-pose");expect(diagnostics[0]).toMatchObject({state:"conditional",raw:{estimatorAdmission:false,physicalUp:null},backendConsumed:null});
    expect(host.poseAck).toHaveBeenCalledWith("native-session:pose:1");
  });
});

function nativePose():Record<string,unknown>{const pose={translation:[0,0,0],quaternionXyzw:[0,0,0,1]};return{
  schema:"walkthu-arcore-pose-v1",ackToken:"native-session:pose:1",sessionEpoch:"native-session",referenceEpoch:"reference",sameFrameWorldScope:"native-session:update:1",
  sourceTimestampNs:"1000000000",sourceClock:"arcore-frame-api-undefined-timebase",androidCameraTimestampNs:"9007199254740993",receiptElapsedRealtimeNs:"9007199254740994",
  validTrackedUpdateOrdinal:"1",transportSkippedValidPoseUpdates:"0",trackingState:"TRACKING",anchorTrackingState:"TRACKING",estimatorAdmission:false,hardwareQualified:false,
  physicalUp:null,clockMapping:null,clockErrorNs:null,geometricAccuracyBoundMetres:null,nativeBuildIdentity:null,units:"api-metres",frameConvention:"right-handed-camera-X-right-Y-up-minus-Z-forward",
  referenceAxes:"ARCore-world-axes-at-reference-creation",poseTimeMeaning:"center-of-exposure-center-image-row",poseVsFrameTimestampOffsetNs:null,declaredClientArtifact:"com.google.ar:core:1.57.0",
  worldFromCamera:pose,worldFromReferenceAnchor:pose,referenceAnchorFromCamera:pose,maximumReferenceDistanceMetres:8,referenceWithin8mGuidance:true,
  sdkPlaneUpEvidence:{state:"conditional-sdk-upward-plane-normal",scope:"this-frame-updated-trackables-only",incomplete:false,visited:1,agreementGateDegrees:1,physicalGravityAccuracy:null,
    referenceAnchorUpCandidate:[0,1,0],planes:[{type:"HORIZONTAL_UPWARD_FACING",trackingState:"TRACKING",referenceAnchorNormal:[0,1,0]}]}};}
