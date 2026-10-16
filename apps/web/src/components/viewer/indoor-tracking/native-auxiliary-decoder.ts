// SPDX-License-Identifier: MIT
import type {IndoorDecision, IndoorTrackingEvent} from "@walkthrough/shared";
import {createNativeAuxiliaryAdapter} from "../../../../../../experiments/native-auxiliary-adapter/adapter";
import {auxiliaryCopy, auxiliaryEncoded, type NativeAuxiliaryDelivery,type NativeAuxiliaryCounters} from "./native-auxiliary-protocol";

export type NativeViewerAuxiliaryBatch = {kind:"native-auxiliary-batch";batchId:string;
  derivedEvents:readonly IndoorTrackingEvent[];
  nativeAuxiliary:{schema:"walkthu-native-auxiliary-journal/v2";nativeEnvelope:NativeAuxiliaryDelivery;
    transport?:{native:NativeAuxiliaryCounters;web:NativeAuxiliaryCounters};
    webReceiptSessionMs:number;timeBasis:"web-receipt-only-native-clock-unmapped";
  };
};
/** Realm-local journal identity only; never a sensor ordinal, time or authority.
 * Each owned decoder gets a fresh bounded namespace, including stop/start in the
 * same engine. Request/session strings stay intact in the envelope, not in IDs. */
export function nextNativeAuxiliaryCounter(previous:number):number|null {
  return Number.isSafeInteger(previous)&&previous>=0&&previous<Number.MAX_SAFE_INTEGER?previous+1:null;
}
let namespaceCounter=0;
function allocateNamespace():string|null {
  const next=nextNativeAuxiliaryCounter(namespaceCounter);
  if(next===null)return null;
  namespaceCounter=next;return `native-auxiliary:${next}`;
}
const text=(v:unknown):v is string=>typeof v==="string"&&v.length>0&&v.length<=256;
function frozen<T>(value:T):T{if(value&&typeof value==="object"){for(const child of Object.values(value))frozen(child);Object.freeze(value);}return value;}

/** A fresh decoder belongs to one viewer request. Raw native mappings stay nested;
 * they can NEVER become a cross-realm web session clock mapping here. */
export function createNativeAuxiliaryDecoder(requestId:string,webSessionId:string){
  const namespace=allocateNamespace();
  let nativeEpoch:string|null=null,sourceIdentity:string|null=null,adapter:ReturnType<typeof createNativeAuxiliaryAdapter>|null=null,sequence=0,closed=namespace===null;
  return Object.freeze({close(){closed=true;adapter?.close();},
    accept(input:unknown,epoch:string,webReceiptSessionMs:number):NativeViewerAuxiliaryBatch|null {
      if(closed||namespace===null)return null;
      try{
        if(!text(epoch)||!Number.isFinite(webReceiptSessionMs)||webReceiptSessionMs<0||webReceiptSessionMs>86400000)throw Error("auxiliary-web-receipt");
        const delivery=auxiliaryCopy(input) as NativeAuxiliaryDelivery;
        if(!delivery||Object.keys(delivery).sort().join(" ")!=="nativeResult sourceBatch sourceOwner sourceReceipt")throw Error("auxiliary-delivery-fields");
        const owner=delivery.sourceOwner;
        if(owner.ownerScope!==requestId||owner.nativeSessionEpoch!==epoch||owner.clockScope.sessionId!==requestId||owner.clockScope.hostClockId!=="native-js-performance")throw Error("auxiliary-current-source-owner");
        const identity=auxiliaryEncoded(owner);if(identity===null||(nativeEpoch!==null&&nativeEpoch!==epoch)||(sourceIdentity!==null&&sourceIdentity!==identity))throw Error("auxiliary-source-scope-changed");
        if(!adapter){adapter=createNativeAuxiliaryAdapter(owner);nativeEpoch=epoch;sourceIdentity=identity;}
        const checked=adapter.accept(delivery.sourceBatch,delivery.sourceReceipt,null);
        if(checked.status!=="accepted"||auxiliaryEncoded(checked)!==auxiliaryEncoded(delivery.nativeResult))throw Error("auxiliary-native-result-mismatch");
        const next=nextNativeAuxiliaryCounter(sequence);if(next===null)throw Error("auxiliary-sequence-exhausted");
        sequence=next;const id=`${namespace}:batch:${sequence}`;
        const nativeAuxiliary={schema:"walkthu-native-auxiliary-journal/v2" as const,nativeEnvelope:delivery,webReceiptSessionMs,timeBasis:"web-receipt-only-native-clock-unmapped" as const};
        // Only pressure is an existing scalar core event. Magnetic vectors and all
        // original native clocks remain in this same raw journal envelope.
        const events:IndoorTrackingEvent[]=checked.pressureCandidates.map((p,i)=>({...p.event,eventId:`${id}:pressure:${i}`,receivedSessionMs:webReceiptSessionMs,
          clock:{...p.event.clock,mappedSessionMs:null,mappingErrorMs:null}}));
        if(events.length===0)events.push({kind:"signal-status",signal:"magnetic",status:"unknown",reason:"native-magnetic-heading-unqualified",eventId:id,receivedSessionMs:webReceiptSessionMs,
          clock:{id:"native-auxiliary-web-receipt",epoch:webSessionId,value:webReceiptSessionMs,unit:"ms",semantics:"receipt-only",mappedSessionMs:null,mappingErrorMs:null}});
        return frozen({kind:"native-auxiliary-batch",batchId:id,derivedEvents:events,nativeAuxiliary});
      }catch{closed=true;adapter?.close();return null;}
    },
  });
}
/** One append owns the entire raw batch and every actual per-event core decision.
 * The journal's legacy decision slot is explicitly the first derived decision;
 * consumers must use derivedDecisions for complete batch accounting. No child
 * references or later appends can survive a failed whole-batch append. */
export function appendNativeAuxiliaryBatch(batch:NativeViewerAuxiliaryBatch,accept:(event:IndoorTrackingEvent)=>IndoorDecision,append:(raw:unknown,decision:IndoorDecision)=>unknown):void {
  const derivedDecisions=batch.derivedEvents.map((event,index)=>({index,eventId:event.eventId,event,decision:accept(event)}));
  if(derivedDecisions.length===0)throw Error("auxiliary-empty-derived-batch");
  const envelope={kind:batch.kind,batchId:batch.batchId,nativeAuxiliary:batch.nativeAuxiliary};
  append(frozen({...envelope,journalDecisionBasis:"first-derived-decision-only",derivedDecisions}),derivedDecisions[0].decision);
}
