// Authored port/queue/lease races only: no Binder, JNI, ELF or real process claims.
import {it,expect,vi,afterEach} from "vitest";
afterEach(()=>{vi.restoreAllMocks();vi.useRealTimers();});
import {bindNativeBasaltPort,NATIVE_BASALT_PROTOCOL,type NativeOwnedModule} from "./owned-port";
import type {NativeCompletion,NativeCreate,NativeUnavailable,NativeWithdrawal} from "./index";
const request={} as NativeCreate;
function deferred<T>(){let resolve!:(v:T)=>void;const promise=new Promise<T>(r=>{resolve=r;});return{promise,resolve};}
function harness(){
 let token:string|null=null,serial=0,cancelled=false,active=false,queued=false,creates=0;
 const calls:{kind:string;token:string|null}[]=[],callbacks:((e:NativeWithdrawal)=>void)[]=[];
 let createGate:ReturnType<typeof deferred<void>>|null=null,foreign=false,failed=false;
 const unavailable=(reason:string):NativeUnavailable=>({status:"unavailable",protocol:NATIVE_BASALT_PROTOCOL,reason,nativeQualified:false,hardwareQualified:false,metricPose:null});
 const result=(lease:string):NativeCompletion=>({status:failed?"retired":"completed",protocol:NATIVE_BASALT_PROTOCOL,ownerLease:foreign?"foreign":lease,
  owner:"authored-binder-owner",processEpoch:"authored-process",requestId:"1",receiptAcknowledged:true,requestSha256:"a".repeat(64),sourceProvenanceUtf8:null,
  nativeReplyUtf8:"{}",nativeReplySha256:"b".repeat(64),nativeFailed:failed,binderDeathObserved:failed,processExitObserved:failed,disposed:false,nativeQualified:false,hardwareQualified:false});
 const native:NativeOwnedModule={protocol:()=>NATIVE_BASALT_PROTOCOL,
  async inspect(){return unavailable("authored-no-ELF");},
  reserveOwner(){calls.push({kind:"reserve",token:null});if(token!==null&&!cancelled)return unavailable("busy");token="lease-"+(++serial);cancelled=false;active=false;return{status:"reserved",protocol:NATIVE_BASALT_PROTOCOL,ownerLease:token};},
  async createOwned(exact){calls.push({kind:"create-dispatch",token:exact});queued=true;if(createGate)await createGate.promise;queued=false;
    if(exact!==token||cancelled)return unavailable("cancelled-before-native-create");creates++;active=true;return result(exact);},
  async submitOwned(exact){calls.push({kind:"submit",token:exact});return exact===token&&active&&!cancelled?result(exact):unavailable("inactive");},
  async pumpOwned(exact){calls.push({kind:"pump",token:exact});return exact===token&&active&&!cancelled?result(exact):unavailable("inactive");},
  async closeOwned(exact){calls.push({kind:"close",token:exact});if(exact!==token||!active||cancelled)return unavailable("inactive");cancelled=true;active=false;return{...result(exact),disposed:true,binderDeathObserved:true,processExitObserved:true};},
  withdrawOwned(exact){calls.push({kind:"withdraw",token:exact});if(token===exact){cancelled=true;active=false;}},
  addListener(_event,callback){callbacks.push(callback);return{remove(){/* Saved callback deliberately remains callable in this race harness. */}};},
 };
 return{native,port:()=>bindNativeBasaltPort(native),calls,callbacks,get token(){return token;},get creates(){return creates;},get queued(){return queued;},
  deferCreate(){createGate=deferred<void>();return createGate;},foreign(){foreign=true;},fail(){failed=true;},
  event(lease:string):NativeWithdrawal{return{ownerLease:lease,owner:"authored-binder-owner",processEpoch:"authored-process",reason:"authored-death",nativeQualified:false,metricPose:null};}};
}
it("lookup/inspection/listener registration do not reserve",async()=>{const h=harness(),p=h.port();p.onWithdrawal(()=>{});await p.inspect();expect(h.calls).toEqual([]);});
it("withdraw before explicit create closes forever without native reservation",async()=>{const h=harness(),p=h.port();p.withdraw();expect((await p.create(request)).status).toBe("unavailable");expect(h.calls).toEqual([]);});
it("close before create prevents all later create",async()=>{const h=harness(),p=h.port();await p.close();await p.create(request);expect(h.calls).toEqual([]);});
it("busy reservation does not withdraw existing owner",async()=>{const h=harness(),a=h.port(),b=h.port();await a.create(request);expect((await b.create(request)).status).toBe("unavailable");await b.close();expect((await a.pump({} as never)).status).toBe("completed");expect(h.calls.filter(x=>x.kind==="withdraw")).toEqual([]);});
it("raced explicit creates have only one admitted reservation",async()=>{const h=harness(),a=h.port(),b=h.port(),gate=h.deferCreate();const first=a.create(request);expect(h.queued).toBe(true);expect((await b.create(request)).status).toBe("unavailable");gate.resolve();await first;expect(h.creates).toBe(1);});
it("cancel queued create before async native admission cannot later create",async()=>{const h=harness(),p=h.port(),gate=h.deferCreate();const work=p.create(request);p.withdraw();gate.resolve();expect((await work).status).toBe("unavailable");expect(h.creates).toBe(0);});
it("old cleanup cannot close or withdraw replacement owner",async()=>{const h=harness(),a=h.port();await a.create(request);await a.close();const b=h.port();await b.create(request);const current=h.token;const before=h.calls.length;a.withdraw();await a.close();expect(h.calls.slice(before).every(x=>x.token!==current)).toBe(true);expect((await b.pump({} as never)).status).toBe("completed");});
it("saved removed callbacks cannot withdraw replacement owner",async()=>{const h=harness(),a=h.port();let old=0,next=0;a.onWithdrawal(()=>old++);await a.create(request);const first=h.token!;await a.close();const b=h.port();b.onWithdrawal(()=>next++);await b.create(request);for(const callback of h.callbacks)callback(h.event(first));expect(old).toBe(0);expect(next).toBe(0);expect((await b.pump({} as never)).status).toBe("completed");});
it("one port cannot reserve a second creation",async()=>{const h=harness(),p=h.port();await p.create(request);await p.create(request);expect(h.calls.filter(x=>x.kind==="reserve")).toHaveLength(1);expect(h.creates).toBe(1);});
it("normal close captures exact lease and returns same actual evidence once",async()=>{const h=harness(),p=h.port();await p.create(request);const first=p.close(),second=p.close();expect(first).toBe(second);expect((await first).status).toBe("completed");expect(h.calls.filter(x=>x.kind==="close")).toEqual([{kind:"close",token:"lease-1"}]);});
it("foreign completion poisons only this immutable lease",async()=>{const h=harness(),p=h.port();h.foreign();expect((await p.create(request)).status).toBe("unavailable");expect(h.calls.at(-1)).toEqual({kind:"withdraw",token:"lease-1"});});
it("oversized owned payload cancels without async native entry",async()=>{const h=harness(),p=h.port();await p.create({padding:"x".repeat(524289)} as unknown as NativeCreate);expect(h.creates).toBe(0);expect(h.calls.some(x=>x.kind==="create-dispatch")).toBe(false);expect(h.calls.at(-1)?.kind).toBe("withdraw");});
it("actual retired reply retains distinct death/exit evidence",async()=>{const h=harness(),p=h.port();h.fail();const r=await p.create(request);expect(r.status).toBe("retired");if(r.status!=="unavailable")expect(r.processExitObserved).toBe(true);expect((await p.close()).status).toBe("unavailable");});
it("one active lease withdrawal is delivered once and blocks further sends",async()=>{const h=harness(),p=h.port();let n=0;p.onWithdrawal(()=>n++);await p.create(request);for(let i=0;i<2;i++)h.callbacks[0](h.event(h.token!));expect(n).toBe(1);const before=h.calls.length;await p.pump({} as never);expect(h.calls).toHaveLength(before);});

it("never-delivered create settles promptly on local cancellation",async()=>{const h=harness(),p=h.port();h.deferCreate();const create=p.create(request);p.withdraw();expect((await create).status).toBe("unavailable");expect((await p.close()).status).toBe("unavailable");expect(h.creates).toBe(0);});
it("never-delivered inspection cancels with no lease or native create",async()=>{const h=harness(),p=bindNativeBasaltPort({...h.native,inspect:()=>new Promise<never>(()=>{})});const inspect=p.inspect();p.withdraw();expect((await inspect).status).toBe("unavailable");expect(h.calls).toEqual([]);});
it("never-delivered create reaches the unchanged5000 deadline",async()=>{vi.useFakeTimers();const h=harness(),p=h.port();h.deferCreate();const work=p.create(request);await vi.advanceTimersByTimeAsync(5000);expect((await work).status).toBe("unavailable");expect(h.calls.at(-1)).toEqual({kind:"withdraw",token:"lease-1"});});
it("never-delivered inspect reaches bounded metadata deadline without reservation",async()=>{vi.useFakeTimers();const h=harness(),p=bindNativeBasaltPort({...h.native,inspect:()=>new Promise<never>(()=>{})});const work=p.inspect();await vi.advanceTimersByTimeAsync(5000);expect((await work).status).toBe("unavailable");expect(h.calls).toEqual([]);});
it("create observed after5000 is rejected even before timer delivery",async()=>{let now=100;vi.spyOn(performance,"now").mockImplementation(()=>now);const h=harness(),gate=h.deferCreate(),p=h.port();const work=p.create(request);now=5100;gate.resolve();expect((await work).status).toBe("unavailable");expect(h.calls.at(-1)?.kind).toBe("withdraw");});
it("operation observed after900 never receives a delayed-timer pass",async()=>{let now=100;vi.spyOn(performance,"now").mockImplementation(()=>now);const h=harness(),p=h.port();await p.create(request);const work=p.pump({}as never);now=1000;expect((await work).status).toBe("unavailable");});
it("clock rollback cancels only the exact lease",async()=>{let now=100;vi.spyOn(performance,"now").mockImplementation(()=>now);const h=harness(),gate=h.deferCreate(),p=h.port();const work=p.create(request);now=99;gate.resolve();expect((await work).status).toBe("unavailable");expect(h.calls.at(-1)).toEqual({kind:"withdraw",token:"lease-1"});});
it("throwing listener removal cannot prevent cancellation or withdrawal",async()=>{const h=harness(),p=bindNativeBasaltPort({...h.native,addListener:()=>({remove(){throw Error("authored-remove-failed");}})});p.onWithdrawal(()=>{});h.deferCreate();const work=p.create(request);expect(()=>p.withdraw()).not.toThrow();expect((await work).status).toBe("unavailable");expect(h.calls.at(-1)).toEqual({kind:"withdraw",token:"lease-1"});});
it("close has only its existing900 delivery plus1000 exit envelope",async()=>{vi.useFakeTimers();const h=harness(),p=bindNativeBasaltPort({...h.native,closeOwned:()=>new Promise<never>(()=>{})});await p.create(request);const work=p.close();await vi.advanceTimersByTimeAsync(1900);expect((await work).status).toBe("unavailable");});
it("inspection occupies only one bounded flight without claiming ownership",async()=>{const h=harness(),wait=deferred<Awaited<ReturnType<NativeOwnedModule["inspect"]>>>(),p=bindNativeBasaltPort({...h.native,inspect:()=>wait.promise});const work=p.inspect();expect((await p.create(request)).status).toBe("unavailable");expect(h.calls).toEqual([]);p.withdraw();expect((await work).status).toBe("unavailable");});
