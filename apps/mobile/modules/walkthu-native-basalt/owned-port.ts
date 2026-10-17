// SPDX-License-Identifier: MIT
import type {NativeBasaltPort, NativeCompletion, NativeInspection, NativeUnavailable, NativeWithdrawal} from "./index";
export const NATIVE_BASALT_PROTOCOL = "walkthu-native-basalt-owned-port/v2" as const;
type Result = NativeCompletion | NativeUnavailable;
type Reservation = NativeUnavailable | Readonly<{status:"reserved";protocol:typeof NATIVE_BASALT_PROTOCOL;ownerLease:string}>;
export type NativeOwnedModule = Readonly<{
  protocol():string; inspect():Promise<NativeInspection>;
  reserveOwner():Reservation;
  createOwned(token:string,payload:string):Promise<Result>;
  submitOwned(token:string,payload:string):Promise<Result>;
  pumpOwned(token:string,payload:string):Promise<Result>;
  closeOwned(token:string):Promise<Result>; withdrawOwned(token:string):void;
  addListener(event:"onWithdrawal",listener:(event:NativeWithdrawal)=>void):{remove():void};
}>;
function unavailable(reason:string):NativeUnavailable {return {status:"unavailable",protocol:NATIVE_BASALT_PROTOCOL,
  reason,nativeQualified:false,hardwareQualified:false,metricPose:null};}
function encode(request:unknown):string {
  const text=JSON.stringify(request);if(typeof text!=="string")throw Error("invalid-native-request");
  let bytes=0;for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);if(c<128)bytes++;else if(c<2048)bytes+=2;
    else if(c>=0xd800&&c<=0xdbff){const low=text.charCodeAt(++i);if(!(low>=0xdc00&&low<=0xdfff))throw Error("invalid-utf8");bytes+=4;}
    else{if(c>=0xdc00&&c<=0xdfff)throw Error("invalid-utf8");bytes+=3;}if(bytes>524288)throw Error("native-request-byte-cap");}
  return text;
}
/** Lookup/inspection reserve nothing. Each returned port can create once and closes permanently. */
export function bindNativeBasaltPort(native:NativeOwnedModule):NativeBasaltPort {
  let closed=false, attempted=false, token:string|null=null, active=false, inFlight=false;
  let closeResult:Promise<Result>|null=null;
  const listeners=new Set<()=>void>();
  const detach=()=>{for(const remove of listeners)remove();listeners.clear();};
  const cancel=()=>{if(closed)return;closed=true;active=false;detach();if(token!==null)native.withdrawOwned(token);};
  async function operation(kind:"create"|"submit"|"pump",request:unknown):Promise<Result>{
    if(closed||inFlight||kind!=="create"&&!active)return unavailable("port-closed-or-not-active-or-one-flight");
    if(kind==="create"){
      if(attempted)return unavailable("port-create-already-attempted");attempted=true;
      try{const r=native.reserveOwner();if(r.status!=="reserved"){closed=true;detach();return r;}
        if(r.protocol!==NATIVE_BASALT_PROTOCOL||!/^[-a-zA-Z0-9]{1,128}$/.test(r.ownerLease))throw Error("invalid-native-owner-lease");
        token=r.ownerLease;
      }catch{closed=true;detach();return unavailable("owner-reservation-failed");}
    }
    const exact=token;if(exact===null)return unavailable("missing-owner-lease");
    inFlight=true;
    try{
      const payload=encode(request);
      // Reservation is synchronous before this dispatch. A concurrent withdraw cancels it natively even before the async body starts.
      const result=await (kind==="create"?native.createOwned(exact,payload):kind==="submit"?native.submitOwned(exact,payload):native.pumpOwned(exact,payload));
      if(result.protocol!==NATIVE_BASALT_PROTOCOL||result.status!=="unavailable"&&result.ownerLease!==exact){cancel();return unavailable("foreign-owner-completion");}
      if(closed&&!(result.status!=="unavailable"&&result.nativeFailed))return unavailable("completion-after-port-closed");
      if(result.status==="unavailable"||result.nativeFailed){cancel();return result;}
      active=true;return result;
    }catch{cancel();return unavailable("owned-native-operation-failed");}
    finally{inFlight=false;}
  }
  return {
    inspect:()=>native.inspect(),
    onWithdrawal(listener){let live=true;const subscription=native.addListener("onWithdrawal",event=>{
      if(!live||closed||token===null||event.ownerLease!==token)return;
      // Deliver only this lease; saved callbacks cannot address a replacement port.
      closed=true;active=false;detach();listener(event);
    });const remove=()=>{if(live){live=false;subscription.remove();}};listeners.add(remove);
      return{remove(){remove();listeners.delete(remove);}};},
    create:request=>operation("create",request), submit:request=>operation("submit",request),pump:request=>operation("pump",request),
    close(){if(closeResult)return closeResult;
      if(closed||token===null||!active||inFlight){cancel();closeResult=Promise.resolve(unavailable("port-closed-or-create-not-completed"));return closeResult;}
      const exact=token;closed=true;active=false;detach();
      closeResult=(async()=>{try{const result=await native.closeOwned(exact);
        if(result.protocol!==NATIVE_BASALT_PROTOCOL||result.status!=="unavailable"&&result.ownerLease!==exact){native.withdrawOwned(exact);return unavailable("foreign-close-completion");}
        return result;
      }catch{native.withdrawOwned(exact);return unavailable("owned-native-close-failed");}})();return closeResult;
    },
    withdraw:cancel,
  };
}
