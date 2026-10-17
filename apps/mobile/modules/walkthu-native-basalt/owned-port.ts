// SPDX-License-Identifier: MIT
import type {NativeBasaltPort, NativeCompletion, NativeInspection, NativeUnavailable, NativeWithdrawal} from "./index";
export const NATIVE_BASALT_PROTOCOL = "walkthu-native-basalt-owned-port/v2" as const;
type Result = NativeCompletion | NativeUnavailable;
type Reservation = NativeUnavailable | Readonly<{status:"reserved";protocol:typeof NATIVE_BASALT_PROTOCOL;ownerLease:string}>;
export type NativeOwnedModule = Readonly<{
  protocol():string; inspect():Promise<NativeInspection>;reserveOwner():Reservation;
  createOwned(token:string,payload:string):Promise<Result>;submitOwned(token:string,payload:string):Promise<Result>;
  pumpOwned(token:string,payload:string):Promise<Result>;closeOwned(token:string):Promise<Result>;withdrawOwned(token:string):void;
  addListener(event:"onWithdrawal",listener:(event:NativeWithdrawal)=>void):{remove():void};
}>;
function unavailable(reason:string):NativeUnavailable{return{status:"unavailable",protocol:NATIVE_BASALT_PROTOCOL,
 reason,nativeQualified:false,hardwareQualified:false,metricPose:null};}
function encode(request:unknown):string{
 const text=JSON.stringify(request);if(typeof text!=="string")throw Error("invalid-native-request");
 let bytes=0;for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);if(c<128)bytes++;else if(c<2048)bytes+=2;
  else if(c>=0xd800&&c<=0xdbff){const low=text.charCodeAt(++i);if(!(low>=0xdc00&&low<=0xdfff))throw Error("invalid-utf8");bytes+=4;}
  else{if(c>=0xdc00&&c<=0xdfff)throw Error("invalid-utf8");bytes+=3;}if(bytes>524288)throw Error("native-request-byte-cap");}
 return text;
}
/** Lookup/inspection reserve nothing. Each returned port can create once and closes permanently. */
export function bindNativeBasaltPort(native:NativeOwnedModule):NativeBasaltPort{
 let closed=false,cancelled=false,attempted=false,token:string|null=null,active=false,inFlight=false,lastClock:number|null=null;
 let closeResult:Promise<Result>|null=null,pendingCancel:((error:Error)=>void)|null=null;
 const listeners=new Set<()=>void>();
 const clock=()=>{const value=performance.now();if(!Number.isFinite(value)||value<0||lastClock!==null&&value<lastClock)throw Error("native-port-clock-rollback");lastClock=value;return value;};
 const detach=()=>{for(const remove of listeners){try{remove();}catch{/* Listener cleanup cannot prevent cancellation. */}}listeners.clear();};
 const cancel=()=>{
  if(cancelled)return;cancelled=true;closed=true;active=false;
  const settle=pendingCancel;pendingCancel=null;settle?.(Error("native-port-cancelled"));
  detach();if(token!==null){try{native.withdrawOwned(token);}catch{/* Delivery failure remains unconfirmed retirement. */}}
 };
 async function bounded<T>(start:number,cap:number,work:()=>Promise<T>):Promise<T>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  let rejectCancel!: (error:Error)=>void;
  const cancellation=new Promise<never>((_resolve,reject)=>{rejectCancel=reject;});pendingCancel=rejectCancel;
  try{
   const remaining=cap-(clock()-start);if(remaining<=0)throw Error("native-port-deadline");
   timer=setTimeout(cancel,remaining);
   const value=await Promise.race([work(),cancellation]);
   if(clock()-start>=cap)throw Error("native-port-result-observed-late");
   return value;
  }finally{if(timer!==undefined)clearTimeout(timer);if(pendingCancel===rejectCancel)pendingCancel=null;}
 }
 async function operation(kind:"create"|"submit"|"pump",request:unknown):Promise<Result>{
  if(closed||inFlight||kind!=="create"&&!active)return unavailable("port-closed-or-not-active-or-one-flight");
  let start:number;try{start=clock();}catch{cancel();return unavailable("native-port-clock-invalid");}
  if(kind==="create"){
   if(attempted)return unavailable("port-create-already-attempted");attempted=true;
   try{const r=native.reserveOwner();if(r.status!=="reserved"){closed=true;detach();return r;}
    if(r.protocol!==NATIVE_BASALT_PROTOCOL||!/^[-a-zA-Z0-9]{1,128}$/.test(r.ownerLease))throw Error("invalid-native-owner-lease");token=r.ownerLease;
   }catch{cancel();return unavailable("owner-reservation-failed");}
  }
  const exact=token;if(exact===null)return unavailable("missing-owner-lease");inFlight=true;
  try{
   const payload=encode(request);
   const result=await bounded(start,kind==="create"?5000:900,()=>kind==="create"?native.createOwned(exact,payload):kind==="submit"?native.submitOwned(exact,payload):native.pumpOwned(exact,payload));
   if(result.protocol!==NATIVE_BASALT_PROTOCOL||result.status!=="unavailable"&&result.ownerLease!==exact){cancel();return unavailable("foreign-owner-completion");}
   if(closed&&!(result.status!=="unavailable"&&result.nativeFailed)&&!cancelled)return unavailable("completion-after-port-closed");
   if(cancelled)return unavailable("completion-after-port-cancelled");
   if(result.status==="unavailable"||result.nativeFailed){cancel();return result;}
   active=true;return result;
  }catch{cancel();return unavailable("owned-native-operation-failed-or-deadline");}finally{inFlight=false;}
 }
 return{
  async inspect(){
   if(closed||inFlight)return unavailable("port-closed-or-one-flight");inFlight=true;
   try{const result=await bounded(clock(),5000,()=>native.inspect());if(closed||result.protocol!==NATIVE_BASALT_PROTOCOL)throw Error("late-or-foreign-inspection");return result;}
   catch{cancel();return unavailable("native-inspection-cancelled-failed-or-deadline");}finally{inFlight=false;}
  },
  onWithdrawal(listener){
   if(closed)return{remove(){}};
   let live=true;const subscription=native.addListener("onWithdrawal",event=>{
    if(!live||closed||token===null||event.ownerLease!==token)return;
    // A genuine within-budget failed reply may still carry separate retirement evidence.
    closed=true;active=false;detach();listener(event);
   });const remove=()=>{if(live){live=false;subscription.remove();}};listeners.add(remove);
   return{remove(){try{remove();}catch{/* Removal failure cannot retain authority or block exact-owner retirement. */}finally{listeners.delete(remove);}}};
  },
  create:request=>operation("create",request),submit:request=>operation("submit",request),pump:request=>operation("pump",request),
  close(){
   if(closeResult)return closeResult;
   if(closed||token===null||!active||inFlight){cancel();closeResult=Promise.resolve(unavailable("port-closed-or-create-not-completed"));return closeResult;}
   const exact=token;closed=true;active=false;detach();
   closeResult=(async()=>{try{
    // Native still checks delivery900 and independent death/PID1000. This only bounds their combined JS delivery envelope.
    const result=await bounded(clock(),1900,()=>native.closeOwned(exact));
    if(result.protocol!==NATIVE_BASALT_PROTOCOL||result.status!=="unavailable"&&result.ownerLease!==exact){cancel();return unavailable("foreign-close-completion");}
    return result;
   }catch{cancel();return unavailable("owned-native-close-failed-or-deadline");}})();return closeResult;
  },
  withdraw:cancel,
 };
}
