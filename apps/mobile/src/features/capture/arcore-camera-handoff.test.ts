// SPDX-License-Identifier: MIT
import { describe, expect, it, vi } from "vitest";
import { ArcoreCameraHandoff, type ArcoreNativeHandoff, type ArcoreReservation } from "./arcore-camera-handoff";
const deferred = <T>() => { let resolve!: (v:T)=>void, reject!: (e:unknown)=>void; const promise = new Promise<T>((a,b)=>{resolve=a;reject=b;}); return { promise, resolve, reject }; };
const reservation = (requestId = "1"): ArcoreReservation => ({ reservationId: "native-opaque-reservation", ownerScope: "authored-owner/walkthrough", requestId,
  selectedCameraId: "authored-camera", nativeProof: { kind: "camerax-camera-state-closed", sourceSessionEpoch: "camera-session", cameraBindingEpoch: "camera-binding", cameraId: "authored-camera", receiptElapsedRealtimeNs: "9223372036854775701" } });
function native(): ArcoreNativeHandoff {
  return { protocol: "native-checked-arcore-reservation-v1", reserve: vi.fn<ArcoreNativeHandoff["reserve"]>(async r => ({ state: "reserved", reservation: reservation(r.requestId) })),
    startReserved: vi.fn<ArcoreNativeHandoff["startReserved"]>(async () => ({ state: "started", sessionEpoch: "native-arcore-session" })), release: vi.fn<ArcoreNativeHandoff["release"]>(async () => ({ state: "released" })) };
}
const flush = async () => { for(let i=0;i<12;i++) await Promise.resolve(); };
describe("native-proof camera handoff coordinator", () => {
  it("has no token-only start or software-unmount fallback when the native proof port is absent", async () => {
    const c = new ArcoreCameraHandoff("authored-owner/walkthrough",null);
    expect(await c.start()).toBe(false); expect(c.snapshot().reason).toBe("native-cross-camera-release-proof-unavailable");
  });
  it("passes only a copied scoped reservation to the native selected-camera revalidation", async () => {
    const n = native(), c = new ArcoreCameraHandoff("authored-owner/walkthrough",n);
    expect(await c.start()).toBe(true); expect(c.snapshot().phase).toBe("active");
    expect(n.startReserved).toHaveBeenCalledOnce(); const r = vi.mocked(n.startReserved).mock.calls[0][0];
    expect(Object.isFrozen(r)).toBe(true); expect(Object.isFrozen(r.nativeProof)).toBe(true);
    expect(await c.start()).toBe(false); c.stop(); await flush(); expect(n.release).toHaveBeenCalledOnce();
    const fresh=native();fresh.reserve=vi.fn<ArcoreNativeHandoff["reserve"]>(async request=>({state:"reserved",reservation:{...reservation(request.requestId),nativeProof:{
      kind:"fresh-broker-process-no-registered-camera-history",brokerProcessEpoch:"authored-process",receiptElapsedRealtimeNs:"1000",physicalCameraAbsence:null}}}));
    const freshOwner=new ArcoreCameraHandoff("authored-owner/walkthrough",fresh);expect(await freshOwner.start()).toBe(true);
    expect(vi.mocked(fresh.startReserved).mock.calls[0][0].nativeProof).toMatchObject({kind:"fresh-broker-process-no-registered-camera-history",physicalCameraAbsence:null});
  });
  it("does not start on malformed, cross-scope or mismatched camera proof", async () => {
    for(const change of [{ ownerScope:"other" }, { selectedCameraId:"different-camera" }, { requestId:"old" },
      { nativeProof: { ...reservation().nativeProof, receiptElapsedRealtimeNs:"9223372036854775808" } }]) {
      const n = native(); n.reserve = vi.fn<ArcoreNativeHandoff["reserve"]>(async () => ({ state:"reserved", reservation:{ ...reservation(), ...change } }));
      const c = new ArcoreCameraHandoff("authored-owner/walkthrough",n); expect(await c.start()).toBe(false); expect(n.startReserved).not.toHaveBeenCalled();
    }
  });
  it("stop settles caller promptly during unresolved reserve; late grant closes once and blocks a new admission meanwhile", async () => {
    const n = native(), wait = deferred<Awaited<ReturnType<ArcoreNativeHandoff["reserve"]>>>(); n.reserve = vi.fn(()=>wait.promise);
    const c = new ArcoreCameraHandoff("authored-owner/walkthrough",n), first=c.start(); c.stop();
    expect(await first).toBe(false); expect(await c.start()).toBe(false);
    wait.resolve({ state:"reserved", reservation:reservation() }); await flush();
    expect(n.startReserved).not.toHaveBeenCalled(); expect(n.release).toHaveBeenCalledOnce(); expect(c.snapshot().phase).toBe("idle");
  });
  it("keeps start/close ownership when stop races a native start and close finishes before start", async () => {
    const n=native(), started=deferred<Awaited<ReturnType<ArcoreNativeHandoff["startReserved"]>>>(); n.startReserved=vi.fn(()=>started.promise);
    const c=new ArcoreCameraHandoff("authored-owner/walkthrough",n), first=c.start(); await flush(); c.stop(); await flush();
    expect(await first).toBe(false); expect(await c.start()).toBe(false);
    started.resolve({state:"started",sessionEpoch:"late-old"}); await flush(); expect(n.release).toHaveBeenCalledOnce(); expect(c.snapshot().sessionEpoch).toBeNull();
    expect(await c.start()).toBe(true);
  });
  it("keeps native close unknown/closing separate from released and never equates receipt with consumption", async () => {
    const n=native(); n.release=vi.fn<ArcoreNativeHandoff["release"]>(async()=>({state:"closing"}));
    const c=new ArcoreCameraHandoff("authored-owner/walkthrough",n); await c.start(); c.stop(); await flush();
    expect(c.snapshot()).toMatchObject({phase:"unknown",reason:"native-close-closing",sessionEpoch:null});
  });
  it("retains failed native binding rather than accepting a started response with no epoch", async () => {
    const n=native(); n.startReserved=vi.fn<ArcoreNativeHandoff["startReserved"]>(async()=>({state:"started",sessionEpoch:""}));
    const c=new ArcoreCameraHandoff("authored-owner/walkthrough",n); expect(await c.start()).toBe(false); expect(n.release).toHaveBeenCalledOnce();
  });
  it("late reserve rejection cannot publish a new session after caller cancellation", async () => {
    const n=native(), wait=deferred<Awaited<ReturnType<ArcoreNativeHandoff["reserve"]>>>(); n.reserve=()=>wait.promise;
    const c=new ArcoreCameraHandoff("authored-owner/walkthrough",n), first=c.start(); c.stop(); expect(await first).toBe(false);
    wait.reject(new Error("authored rejection")); await flush(); expect(c.snapshot().sessionEpoch).toBeNull(); expect(n.startReserved).not.toHaveBeenCalled();
  });
});
