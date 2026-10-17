// Test-only authored ports. No cases are registered by importing this fixture.
import React from "react";
import {cleanup} from "@testing-library/react";
import {afterEach,beforeEach,vi} from "vitest";
import type {IndoorCaptureProcessor} from "../../../src/features/capture/indoor-capture-controller";
import type {NativeAuxiliarySourceScope} from "../../../src/features/capture/native-auxiliary-source";
import type {NativeAuxiliaryDelivery} from "../../../../../experiments/native-auxiliary-adapter/transport";
import type {WitnessV2Close} from "./session";
const h=vi.hoisted(()=>({runtime:null as ReturnType<typeof import('./useNativeWitnessV2Source').useNativeWitnessV2Source>|null,capture:null as {processor?:IndoorCaptureProcessor;onSourceScope?(scope:NativeAuxiliarySourceScope):void;onClose():void}|null,listeners:new Set<(value:string)=>void>(),close:vi.fn()}));
vi.mock("react-native",async()=>{const R=await import("react");return{View:({children}:{children:React.ReactNode})=>R.createElement("div",null,children),Text:({children}:{children:React.ReactNode})=>R.createElement("span",null,children),Pressable:({children,onPress,disabled,accessibilityRole}:{children:React.ReactNode;onPress?():void;disabled?:boolean;accessibilityRole?:string})=>R.createElement("button",{onClick:onPress,disabled,role:accessibilityRole},children),AppState:{currentState:"active",addEventListener:(_name:string,fn:(value:string)=>void)=>{h.listeners.add(fn);return{remove:()=>h.listeners.delete(fn)};}},BackHandler:{addEventListener:()=>({remove(){}})}};});
vi.mock("./useNativeWitnessV2Source",()=>({useNativeWitnessV2Source:()=>h.runtime}));
vi.mock("../../../src/features/capture/IndoorCaptureSession",async()=>{const R=await import("react");return{IndoorCaptureSession:(props:NonNullable<typeof h.capture>)=>{R.useLayoutEffect(()=>{h.capture=props;},[props]);return R.createElement("div",{"data-testid":"authored-capture"});}};});
import {NativeBasaltWitnessIndoorSession} from "../NativeBasaltWitnessIndoorSession";
export const evidence=(disposed:boolean):WitnessV2Close=>({disposed,nativeDestroyed:disposed,binderDeathObserved:disposed,processExitObserved:disposed,reason:"authored-exit-evidence"});
export function runtime(){return{status:"ready" as const,processor:{async processFrame(){return{state:"unknown" as const,featureCount:0,reason:"authored"};},reset:vi.fn()},close:()=>h.close()};}
export function view(onClose=vi.fn(),ownerScope="authored-one"){return <NativeBasaltWitnessIndoorSession ownerScope={ownerScope} onClose={onClose} onEvent={vi.fn()}/>;}
export const admittedAuxiliaryScope:NativeAuxiliarySourceScope={controllerId:"authored-controller-1",generation:1,nativeSessionEpoch:"native-session",active:true};
export function auxiliaryView(sink:(delivery:NativeAuxiliaryDelivery)=>void,ownerScope="authored-one"){return <NativeBasaltWitnessIndoorSession ownerScope={ownerScope} onClose={vi.fn()} onEvent={vi.fn()} onAuxiliary={sink}/>;}
export function nativeSessionHarness(){return h;}
export function installNativeSessionHooks(){
 beforeEach(()=>{h.close.mockReset().mockResolvedValue(evidence(true));h.runtime=runtime();h.capture=null;h.listeners.clear();});afterEach(cleanup);
}
