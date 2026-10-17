// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const host=vi.hoisted(()=>({
  available:true,clockMethod:true,order:[] as string[],prepareHandoff:vi.fn(),listeners:new Set<(v:string)=>void>(),
  nativeProps:null as null|{onAuxiliary(e:{nativeEvent:Record<string,unknown>}):void;onCaptureStatus(e:{nativeEvent:Record<string,unknown>}):void},
  requestPermission:vi.fn(async()=>({granted:true})),read:vi.fn(),auxiliaryAck:vi.fn(async()=>true),imuAck:vi.fn(async()=>true),frameAck:vi.fn(async()=>true),
}));
vi.mock("react-native",async()=>{
  const R=await import("react"),box=(p:{children?:React.ReactNode})=>R.createElement("div",null,p.children);
  return {View:box,Text:(p:{children?:React.ReactNode})=>R.createElement("span",null,p.children),StyleSheet:{create:<T,>(v:T)=>v},
    Pressable:(p:{children?:React.ReactNode;onPress?():void})=>R.createElement("button",{onClick:p.onPress},p.children),
    AppState:{currentState:"active",addEventListener:(_name:string,fn:(v:string)=>void)=>{host.listeners.add(fn);return{remove:()=>host.listeners.delete(fn)};}},
  };
});
vi.mock("expo-camera",()=>({Camera:{requestCameraPermissionsAsync:()=>host.requestPermission()}}));
vi.mock("../../../modules/walkthu-indoor-capture",async()=>{
  const R=await import("react");
  const NativeView=R.forwardRef((props:NonNullable<typeof host.nativeProps>,ref)=>{
    R.useImperativeHandle(ref,()=>({acknowledgeFrame:host.frameAck,acknowledgeImu:host.imuAck,acknowledgeAuxiliary:host.auxiliaryAck,
      ...(host.clockMethod?{readElapsedRealtimeClock:host.read}:{})}),[]);
    R.useLayoutEffect(()=>{host.nativeProps=props;},[props]);
    R.useEffect(()=>{host.order.push("native-mounted");props.onCaptureStatus({nativeEvent:{protocol:"walkthu-android-capture-v1",state:"warming",sessionEpoch:"authored-native"}});},[]);
    return R.createElement("div",{"data-testid":"actual-indoor-native-host"});
  });
  return {getIndoorCaptureView:()=>host.available?NativeView:null,prepareIndoorCaptureHandoff:host.prepareHandoff};
});
import {IndoorCaptureSession} from "./IndoorCaptureSession";
import type {NativeAuxiliaryBatch} from "./indoor-capture-controller";
const deferred=<T,>()=>{let resolve!:(v:T)=>void;const promise=new Promise<T>(r=>{resolve=r;});return{promise,resolve};};
function auxiliary(){return{protocol:"walkthu-android-capture-v1",kind:"auxiliary-candidates",token:"authored-native:auxiliary:callback-1",sessionEpoch:"authored-native",
  sourceClockId:"android-elapsed-realtime",sourceClockUnit:"ns",droppedSamples:"0",droppedBatchesForUnacknowledgedAuxiliary:"0",metricPose:null,walkingHeadingRad:null,floorChange:null,acquisitionQualification:"unknown",
  samples:[{kind:"pressure",typeRaw:6,registrationId:"authored-native:registered-pressure",registrationEpoch:"authored-native:sensor-registrations",observationOrdinal:1,
    timestampNs:"9007199254740993",receiptElapsedRealtimeNs:"9007199254740994",values:[1013.25],unit:"hPa",accuracyRaw:3,coordinateFrame:"scalar-pressure",requestedPeriodUs:100000,observedCadence:null,axisTransform:null}]};}
async function open(){fireEvent.click(await screen.findByRole("button",{name:"Start sources"}));await screen.findByTestId("actual-indoor-native-host");await waitFor(()=>expect(host.nativeProps).not.toBeNull());}
beforeEach(()=>{cleanup();vi.clearAllMocks();host.available=true;host.clockMethod=true;host.nativeProps=null;host.listeners.clear();host.order=[];host.prepareHandoff.mockReset().mockImplementation(()=>{host.order.push("history-admitted");return"native-participant";});host.requestPermission.mockReset().mockResolvedValue({granted:true});
  host.read.mockReset().mockResolvedValue({status:"available",reason:"native-read",sessionEpoch:"authored-native",clockId:"android-elapsed-realtime",valueNs:"9007199254740993",unit:"ns",semantics:"native-read"});});
afterEach(cleanup);
describe("actual IndoorCaptureSession native metadata ports with authored hosts",()=>{
  it("has no native clock/auxiliary request on mount and brackets getter only after explicit start/native epoch",async()=>{
    render(React.createElement(IndoorCaptureSession,{onClose:vi.fn()}));await screen.findByRole("button",{name:"Start sources"});expect(host.read).not.toHaveBeenCalled();expect(host.requestPermission).not.toHaveBeenCalled();
    await open();await waitFor(()=>expect(host.read).toHaveBeenCalledOnce());await screen.findByText(/clock unknown/);
    expect(screen.getByText("Indoor sources · position unavailable")).toBeTruthy();
  });
  it("routes actual onAuxiliary to the separate bounded processor/ACK, preserving hPa without becoming an IMU/pose",async()=>{
    let received:NativeAuxiliaryBatch|null=null;const processor={processFrame:async()=>({state:"unknown" as const,featureCount:0,reason:"authored"}),processAuxiliary:async(v:NativeAuxiliaryBatch)=>{received=v;},reset(){}};
    render(React.createElement(IndoorCaptureSession,{processor,onClose:vi.fn()}));await open();
    await act(async()=>{host.nativeProps?.onAuxiliary({nativeEvent:auxiliary()});});await waitFor(()=>expect(host.auxiliaryAck).toHaveBeenCalledWith("authored-native:auxiliary:callback-1"));
    expect((received as NativeAuxiliaryBatch|null)?.samples[0]).toMatchObject({unit:"hPa",timestampNs:"9007199254740993",values:[1013.25]});
    expect(host.imuAck).not.toHaveBeenCalled();expect(screen.getByText(/1 auxiliary/)).toBeTruthy();expect(screen.getByText(/0 IMU samples received/)).toBeTruthy();
  });
  it("older native binaries without the optional clock getter remain usable with an unknown clock",async()=>{
    host.clockMethod=false;render(React.createElement(IndoorCaptureSession,{onClose:vi.fn()}));await open();expect(host.read).not.toHaveBeenCalled();expect(screen.getByText(/clock unknown/)).toBeTruthy();
  });
  it("admits native participant/history before the actual native view mounts and refuses a failed gate",async()=>{
    const first=render(React.createElement(IndoorCaptureSession,{onClose:vi.fn()}));await open();expect(host.order).toEqual(["history-admitted","native-mounted"]);expect(host.prepareHandoff).toHaveBeenCalledOnce();
    first.unmount();host.nativeProps=null;host.order=[];host.prepareHandoff.mockImplementation(()=>{throw new Error("authored native registration failure");});
    render(React.createElement(IndoorCaptureSession,{onClose:vi.fn()}));fireEvent.click(await screen.findByRole("button",{name:"Start sources"}));
    await screen.findByText(/failed · 0 features/);expect(screen.queryByTestId("actual-indoor-native-host")).toBeNull();expect(host.order).toEqual([]);
  });
  it("background retirement ignores late native clock/auxiliary callbacks and never restarts on foreground",async()=>{
    const wait=deferred<unknown>();host.read.mockReturnValueOnce(wait.promise);render(React.createElement(IndoorCaptureSession,{onClose:vi.fn()}));await open();await waitFor(()=>expect(host.read).toHaveBeenCalledOnce());
    const stale=host.nativeProps;act(()=>{for(const fn of host.listeners)fn("background");});await screen.findByRole("button",{name:"Start sources"});
    await act(async()=>{wait.resolve({status:"available",reason:"late",sessionEpoch:"authored-native",clockId:"android-elapsed-realtime",valueNs:"9007199254740993",unit:"ns",semantics:"native-read"});stale?.onAuxiliary({nativeEvent:auxiliary()});});
    act(()=>{for(const fn of host.listeners)fn("active");});expect(screen.queryByTestId("actual-indoor-native-host")).toBeNull();expect(host.auxiliaryAck).not.toHaveBeenCalled();expect(host.read).toHaveBeenCalledOnce();
  });
  it("publishes only independently accepted native status scope and retires it on Stop",async()=>{const scopes=vi.fn();render(React.createElement(IndoorCaptureSession,{onClose:vi.fn(),onSourceScope:scopes}));await open();await waitFor(()=>expect(scopes.mock.calls.some(([s])=>s.active&&s.nativeSessionEpoch==="authored-native")).toBe(true));const admitted=scopes.mock.calls.findLast(([s])=>s.active)![0];expect(admitted.generation).toBeGreaterThan(0);expect(admitted.controllerId).toMatch(/^native-capture-controller-/);fireEvent.click(screen.getByRole("button",{name:"Stop sources"}));expect(scopes.mock.calls.at(-1)?.[0]).toMatchObject({controllerId:admitted.controllerId,active:false,nativeSessionEpoch:null});});

  it("replaces only the committed source observer when the parent callback changes", async()=>{
    const first=vi.fn(),second=vi.fn(),onClose=vi.fn();
    const rendered=render(React.createElement(IndoorCaptureSession,{onClose,onSourceScope:first}));await open();
    await waitFor(()=>expect(first.mock.calls.some(([scope])=>scope.active)).toBe(true));
    const owned=first.mock.calls.findLast(([scope])=>scope.active)![0],native=host.nativeProps;
    first.mockClear();rendered.rerender(React.createElement(IndoorCaptureSession,{onClose,onSourceScope:second}));
    expect(host.requestPermission).toHaveBeenCalledOnce();expect(host.order.filter(value=>value==="native-mounted")).toHaveLength(1);
    // Subscription is not an invented new native ownership event on render.
    expect(first).not.toHaveBeenCalled();expect(second).not.toHaveBeenCalled();
    act(()=>{native?.onCaptureStatus({nativeEvent:{protocol:"walkthu-android-capture-v1",state:"warming",sessionEpoch:"authored-native"}});
      expect(second.mock.calls.at(-1)?.[0]).toMatchObject({controllerId:owned.controllerId,generation:owned.generation,active:true,nativeSessionEpoch:"authored-native"});});
    expect(first).not.toHaveBeenCalled();fireEvent.click(screen.getByRole("button",{name:"Stop sources"}));
    expect(second.mock.calls.at(-1)?.[0]).toMatchObject({controllerId:owned.controllerId,active:false,nativeSessionEpoch:null});
    expect(host.requestPermission).toHaveBeenCalledOnce();
  });
  it("withdraws synchronously during StrictMode unmount and rejects every stale native status afterward",async()=>{
    const scopes=vi.fn(),rendered=render(React.createElement(React.StrictMode,null,React.createElement(IndoorCaptureSession,{onClose:vi.fn(),onSourceScope:scopes})));
    await open();await waitFor(()=>expect(scopes.mock.calls.some(([scope])=>scope.active)).toBe(true));
    const stale=host.nativeProps,active=scopes.mock.calls.findLast(([scope])=>scope.active)![0];
    expect(host.listeners.size).toBe(1);rendered.unmount();
    expect(scopes.mock.calls.at(-1)?.[0]).toMatchObject({controllerId:active.controllerId,active:false,nativeSessionEpoch:null});
    expect(host.listeners.size).toBe(0);const count=scopes.mock.calls.length;
    act(()=>{stale?.onCaptureStatus({nativeEvent:{protocol:"walkthu-android-capture-v1",state:"warming",sessionEpoch:"authored-native"}});});
    expect(scopes).toHaveBeenCalledTimes(count);
  });

});
