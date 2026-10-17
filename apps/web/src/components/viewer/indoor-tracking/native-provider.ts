import {nativeBasaltV2ViewerEvidence} from "./native-provider-native-basalt-v2";
import { originalFlowViewerEvidence } from "./native-provider-original-flow";
import {createNativeAuxiliaryDecoder,type NativeViewerAuxiliaryBatch} from "./native-auxiliary-decoder";
import {auxiliaryJson,auxiliaryAddressMatches,NATIVE_AUXILIARY_SCHEMA,NATIVE_AUXILIARY_CREDIT_MS,type NativeAuxiliaryCounters} from "./native-auxiliary-protocol";
import { basaltViewerEvidence } from "./native-provider-basalt";
import type { IndoorPose } from "@walkthrough/shared";
import { NATIVE_VIEWER_PULL_MS, NATIVE_VIEWER_SCHEMA, nativeAddressMatches, nativeId, nativeJson, nativeRecord,
  nativeSourceEvent, type NativeSourceEvent, type NativeViewerAddress, type NativeViewerDescriptor, type NativeViewerScope } from "./native-provider-protocol";

export type NativeViewerProviderEvent = NativeSourceEvent & { nativeViewer: {
  navigationNonce: string; requestId: string; nativeSessionEpoch: string | null;
  sourceEvent: NativeSourceEvent | null; diagnostic: Record<string, unknown> | null;
  webReceiptSessionMs: number; timeBasis: "web-receipt-only-native-clock-unmapped";
} };
export type NativeViewerEnvironment = {
  origin: string; pathname: string; secureContext: boolean;
  descriptor(): unknown; visible(): boolean; id(): string;
  send(text: string): void;
  listen(callback: (data: unknown, origin: string) => void): () => void;
  repeat(callback: () => void): () => void;
};
export function browserNativeViewerEnvironment(): NativeViewerEnvironment {
  const nativeWindow = window as Window & { ReactNativeWebView?: { postMessage(text: string): void }; __WALKTHU_NATIVE_VIEWER_V1__?: unknown };
  return { origin: location.origin, pathname: location.pathname, secureContext: window.isSecureContext,
    descriptor: () => nativeWindow.ReactNativeWebView ? nativeWindow.__WALKTHU_NATIVE_VIEWER_V1__ : null,
    visible: () => document.visibilityState === "visible", id: () => crypto.randomUUID(),
    send: text => nativeWindow.ReactNativeWebView?.postMessage(text),
    listen: callback => { const handler = (event: MessageEvent) => { if (event.source === window) callback(event.data, event.origin); };
      window.addEventListener("message", handler); return () => window.removeEventListener("message", handler); },
    repeat: callback => { const timer = window.setInterval(callback, 100); return () => window.clearInterval(timer); } };
}
export function createNativeViewerProvider(options: {
  scope: NativeViewerScope; webSessionId: string; nowSessionMs(): number; canReceive(): boolean;
  onEvent(event: NativeViewerProviderEvent): void; environment?: NativeViewerEnvironment;
  onAuxiliary?(event:NativeViewerAuxiliaryBatch):void;
}) {
  const env = options.environment ?? browserNativeViewerEnvironment();
  let current: { address: NativeViewerAddress; nativeSessionEpoch: string | null; lastSourceNs: bigint | null; lastOrdinal: bigint | null;
    pull: { id: string; sequence: number; sent: number } | null; sequence: number; lastPose: IndoorPose | null;
    basalt: { context: string; target: bigint; consumed: bigint; emission: bigint; captureId: string } | null;
    auxiliary:{decoder:ReturnType<typeof createNativeAuxiliaryDecoder>;credit:{id:string;sequence:number;sent:number}|null;sequence:number;closed:boolean;lastAt:number|null;nativeEpoch:string|null;
      counts:{dropped:number;failed:number;unknown:number};nativeCounts:NativeAuxiliaryCounters|null}; } | null = null;
  let serial = 0; let disposed = false;
  function descriptor(): NativeViewerDescriptor | null {
    const d = nativeRecord(env.descriptor());
    return env.secureContext && env.origin.startsWith("https://") && env.pathname === `/walkthroughs/${encodeURIComponent(options.scope.walkthroughId)}` &&
      d?.schema === NATIVE_VIEWER_SCHEMA && d.origin === env.origin && d.ownerId === options.scope.ownerId &&
      d.walkthroughId === options.scope.walkthroughId && nativeId(d.navigationNonce) ? d as NativeViewerDescriptor : null;
  }
  function envelope(value: number | null, sourceEvent: NativeSourceEvent | null = null, diagnostic: Record<string, unknown> | null = null) {
    const at = options.nowSessionMs();
    return { eventId: `${options.webSessionId}:native:${++serial}`, receivedSessionMs: at,
      clock: { id: "native-viewer-web-receipt", epoch: options.webSessionId, value, unit: "ms" as const,
        semantics: "receipt-only" as const, mappedSessionMs: null, mappingErrorMs: null },
      nativeViewer: { navigationNonce: current?.address.navigationNonce ?? "retired", requestId: current?.address.requestId ?? "retired",
        nativeSessionEpoch: current?.nativeSessionEpoch ?? null, sourceEvent, diagnostic, webReceiptSessionMs: at,
        timeBasis: "web-receipt-only-native-clock-unmapped" as const } };
  }
  function loss(reason: string, sourceEvent: NativeSourceEvent | null = null, diagnostic: Record<string, unknown> | null = null) {
    if (current?.lastPose) {
      options.onEvent({ ...envelope(null, sourceEvent, diagnostic), kind: "provider-pose",
        pose: { ...current.lastPose, tracking: "lost", qualification: "unknown", horizontalHandedness: "unknown" } });
      current.lastPose = null;
    }
    options.onEvent({ ...envelope(null, sourceEvent, diagnostic), kind: "signal-status", signal: "vio", status: "unknown", reason });
  }
  function stop(reason = "native-viewer-stopped", sourceEvent: NativeSourceEvent | null = null, diagnostic: Record<string, unknown> | null = null) {
    if (!current) return;
    const old = current;
    old.auxiliary.closed=true;old.auxiliary.credit=null;old.auxiliary.decoder.close();
    loss(reason, sourceEvent, diagnostic); current = null;
    try { env.send(JSON.stringify({ ...old.address, kind: "stop" })); } catch { /* Local retirement does not depend on native delivery. */ }
  }
  function auxiliaryCredit(){
    if(!current||!options.onAuxiliary)return;
    const target=current,a=target.auxiliary;if(a.closed)return;
    const at=options.nowSessionMs();
    if(!Number.isFinite(at)||at<0||(a.lastAt!==null&&at<a.lastAt)){a.closed=true;a.credit=null;a.decoder.close();a.counts.failed++;return;}
    a.lastAt=at;
    if(a.credit&&at-a.credit.sent<=NATIVE_AUXILIARY_CREDIT_MS)return;
    if(a.credit)a.counts.unknown=Math.min(Number.MAX_SAFE_INTEGER,a.counts.unknown+1);
    if(a.sequence===Number.MAX_SAFE_INTEGER){a.closed=true;return;}
    a.credit={id:env.id(),sequence:++a.sequence,sent:at};
    try{env.send(JSON.stringify({...target.address,schema:NATIVE_AUXILIARY_SCHEMA,kind:"credit",creditId:a.credit.id,creditSequence:a.credit.sequence}));}
    catch{a.counts.failed++;a.closed=true;a.credit=null;a.decoder.close();}
  }
  function pull() {
    if (!current || disposed) return;
    const d = descriptor();
    if (!options.canReceive() || !env.visible() || d?.navigationNonce !== current.address.navigationNonce) { stop("native-viewer-scope-inactive"); return; }
    auxiliaryCredit();
    const at = options.nowSessionMs();
    if (current.pull && at-current.pull.sent <= NATIVE_VIEWER_PULL_MS && at >= current.pull.sent) return;
    if (current.pull) loss("native-viewer-pull-expired");
    if (current.sequence === Number.MAX_SAFE_INTEGER) { stop("native-viewer-sequence-exhausted"); return; }
    current.pull = { id: env.id(), sequence: ++current.sequence, sent: at };
    try { env.send(JSON.stringify({ ...current.address, kind: "pull", pullId: current.pull.id, pullSequence: current.pull.sequence })); }
    catch { stop("native-viewer-transport-failed"); }
  }
  const unlisten = env.listen((data, origin) => {
    if (!current || disposed || origin !== env.origin || !options.canReceive() || !env.visible()) return;
    if (descriptor()?.navigationNonce !== current.address.navigationNonce) { stop("native-viewer-navigation-retired"); return; }
    const auxiliary=auxiliaryJson(data);
    if(auxiliary?.schema===NATIVE_AUXILIARY_SCHEMA){
      const target=current,a=target.auxiliary;
      if(!options.onAuxiliary||a.closed||!auxiliaryAddressMatches(auxiliary,target.address))return;
      const grant=a.credit,at=options.nowSessionMs();
      if(!grant||auxiliary.kind!=="batch"||auxiliary.creditId!==grant.id||auxiliary.creditSequence!==grant.sequence)return;
      a.credit=null;
      const fail=()=>{a.counts.failed=Math.min(Number.MAX_SAFE_INTEGER,a.counts.failed+1);a.closed=true;a.decoder.close();};
      if(!Number.isFinite(at)||at<grant.sent||at-grant.sent>NATIVE_AUXILIARY_CREDIT_MS||a.lastAt!==null&&at<a.lastAt||!nativeId(auxiliary.nativeSessionEpoch)){fail();return;}
      a.lastAt=at;
      if(current.nativeSessionEpoch!==null&&current.nativeSessionEpoch!==auxiliary.nativeSessionEpoch){fail();return;}
      a.nativeEpoch=auxiliary.nativeSessionEpoch;
      const counters=nativeRecord(auxiliary.transport);
      if(!counters||Object.keys(counters).sort().join(" ")!=="dropped failed unknown"||["dropped","failed","unknown"].some(key=>!Number.isSafeInteger(counters[key])||(counters[key] as number)<0||a.nativeCounts!==null&&(counters[key] as number)<a.nativeCounts[key as keyof NativeAuxiliaryCounters])){fail();return;}
      a.nativeCounts=counters as NativeAuxiliaryCounters;
      const batch=a.decoder.accept(auxiliary.delivery,auxiliary.nativeSessionEpoch,at);
      if(batch===null){fail();return;}
      try{
          if(current!==target||a.closed||!options.canReceive()||!env.visible())return;
          const returned:unknown=options.onAuxiliary(Object.freeze({...batch,nativeAuxiliary:Object.freeze({...batch.nativeAuxiliary,transport:Object.freeze({native:Object.freeze({...a.nativeCounts}),web:Object.freeze({...a.counts})})})}));
          if(returned!==undefined){try{Promise.prototype.then.call(returned,()=>undefined,()=>undefined);}catch{/* Non-Promise. */}throw Error("synchronous-auxiliary-sink-required");}
      }catch{a.counts.unknown=Math.min(Number.MAX_SAFE_INTEGER,a.counts.unknown+1);fail();return;}
      if(current===target)auxiliaryCredit();
      return;
    }
    const row = nativeJson(data);
    if (!row || !nativeAddressMatches(row, current.address)) return;
    if (row.kind === "ended") { stop(nativeId(row.reason) ? row.reason : "native-viewer-ended"); return; }
    if (row.kind === "loss") {
      const reason = nativeId(row.reason) ? row.reason : "native-viewer-source-lost";
      const source = nativeSourceEvent(row.nativeEvent) ? row.nativeEvent : null, diagnostic = nativeRecord(row.diagnostic);
      if (current.basalt) stop(reason, source, diagnostic); else loss(reason, source, diagnostic);
      return;
    }
    if (row.kind === "ready") {
      if (row.state === "unsupported") {
        stop("native-viewer-provider-unavailable");
        options.onEvent({ ...envelope(null), kind: "signal-status", signal: "vio", status: "unsupported", reason: "native-viewer-provider-unavailable" });
      }
      return;
    }
    const at = options.nowSessionMs(), grant = current.pull;
    if (row.kind !== "event" || !grant || row.pullId !== grant.id || row.pullSequence !== grant.sequence ||
      at < grant.sent || at-grant.sent > NATIVE_VIEWER_PULL_MS || !nativeId(row.nativeSessionEpoch) || !nativeSourceEvent(row.nativeEvent)) return;
    current.pull = null;
    if (current.nativeSessionEpoch !== null && current.nativeSessionEpoch !== row.nativeSessionEpoch) { stop("native-viewer-source-session-changed"); return; }
    if(current.auxiliary.nativeEpoch!==null&&current.auxiliary.nativeEpoch!==row.nativeSessionEpoch){current.auxiliary.closed=true;current.auxiliary.credit=null;current.auxiliary.decoder.close();}
    current.nativeSessionEpoch = row.nativeSessionEpoch;
    const source = row.nativeEvent, diagnostic = nativeRecord(row.diagnostic);
    if (source.kind === "signal-status") {
      if (source.status !== "available") {
        if (current.basalt) stop(source.reason, source, diagnostic); else loss(source.reason, source, diagnostic);
      }
      return;
    }
    if (source.pose.tracking !== "tracking") {
      if (current.basalt) stop("native-viewer-source-lost", source, diagnostic); else loss("native-viewer-source-lost", source, diagnostic);
      return;
    }
    let pose: IndoorPose;
    if (source.pose.providerId === "basalt-observer-conditional" || source.pose.providerId === "original-flow-observer-conditional" || source.pose.providerId === "generic-original-flow-observer-conditional" || source.pose.providerId === "android-native-basalt-witness-conditional") {
      const originalFlow = source.pose.providerId === "original-flow-observer-conditional" || source.pose.providerId === "generic-original-flow-observer-conditional";
      const nativeV2=source.pose.providerId === "android-native-basalt-witness-conditional";
      const evidence = nativeV2 ? nativeBasaltV2ViewerEvidence(source, diagnostic, current.nativeSessionEpoch) : originalFlow ? originalFlowViewerEvidence(source, diagnostic, current.nativeSessionEpoch) : basaltViewerEvidence(source, diagnostic, current.nativeSessionEpoch);
      const sourceName = nativeV2 ? "native-basalt-v2" : originalFlow ? "original-flow" : "basalt";
      if (!evidence) { if (current.basalt) stop(`native-viewer-${sourceName}-evidence-unavailable`, source, diagnostic);
        else loss(`native-viewer-${sourceName}-evidence-unavailable`, source, diagnostic); return; }
      const previous = current.basalt;
      if (previous && previous.context !== evidence.context || current.lastPose && current.lastPose.providerId !== source.pose.providerId) {
        stop(`native-viewer-${sourceName}-world-changed`, source, diagnostic); return;
      }
      if ((originalFlow || nativeV2) && previous && evidence.target-previous.target > BigInt(250_000_000)) {
        stop("native-viewer-original-flow-source-gap", source, diagnostic); return;
      }
      if (previous && (evidence.target <= previous.target || evidence.consumed <= previous.consumed || evidence.emission < previous.emission || evidence.captureId === previous.captureId)) {
        stop(`native-viewer-${sourceName}-source-replayed`, source, diagnostic); return;
      }
      current.basalt = evidence;
      // The backend world is part of the source coordinate identity. A routing
      // request ID must never hide a worker reset or restore an old registration.
      pose = { ...source.pose, physicalFloorId: null, correlationGroups: [...source.pose.correlationGroups] };
    } else {
      if (current.basalt) { stop("native-viewer-provider-changed", source, diagnostic); return; }
      const raw = nativeRecord(diagnostic?.raw), projection = nativeRecord(diagnostic?.projectionEvidence);
      const decimal = (v: unknown): v is string => typeof v === "string" && /^(0|[1-9][0-9]{0,18})$/.test(v) && BigInt(v) <= BigInt("9223372036854775807");
      if (source.pose.providerId !== "android-arcore-conditional" || diagnostic?.state !== "conditional" ||
        raw?.source !== "walkthu-arcore-pose-v1" || raw.sessionEpoch !== current.nativeSessionEpoch ||
        raw.estimatorAdmission !== false || raw.hardwareQualified !== false || raw.clockMapping !== null ||
        projection?.basis !== "conditional-sdk-upward-plane-assumption" || projection.maximumHoldMs !== 500 ||
        !decimal(raw.sourceTimestampNs) || !decimal(raw.validTrackedUpdateOrdinal)) { loss("native-viewer-conditional-evidence-unavailable", source, diagnostic); return; }
      const stamp = BigInt(raw.sourceTimestampNs), ordinal = BigInt(raw.validTrackedUpdateOrdinal);
      if (stamp <= BigInt(0) || ordinal <= BigInt(0) || (current.lastSourceNs !== null && stamp <= current.lastSourceNs) ||
        (current.lastOrdinal !== null && ordinal <= current.lastOrdinal)) { loss("native-viewer-source-replayed", source, diagnostic); return; }
      current.lastSourceNs = stamp; current.lastOrdinal = ordinal;
      pose = { ...source.pose, frameEpoch: current.address.requestId, physicalFloorId: null,
        correlationGroups: [...source.pose.correlationGroups] };
    }
    current.lastPose = pose;
    options.onEvent({ ...envelope(at, source, diagnostic), kind: "provider-pose", pose });
  });
  const unrecur = env.repeat(pull);
  return {
    available: () => !disposed && descriptor() !== null,
    async start() {
      const d = descriptor();
      if (disposed || current || !d || !options.canReceive() || !env.visible()) return false;
      current = { address: { ...options.scope, schema: NATIVE_VIEWER_SCHEMA, navigationNonce: d.navigationNonce,
        requestId: env.id(), webSessionId: options.webSessionId }, nativeSessionEpoch: null, lastSourceNs: null,
        lastOrdinal: null, pull: null, sequence: 0, lastPose: null, basalt: null,
        auxiliary:{decoder:createNativeAuxiliaryDecoder("pending",options.webSessionId),credit:null,sequence:0,closed:false,lastAt:null,nativeEpoch:null,counts:{dropped:0,failed:0,unknown:0},nativeCounts:null} };
      current.auxiliary.decoder=createNativeAuxiliaryDecoder(current.address.requestId,options.webSessionId);
      try { env.send(JSON.stringify({ ...current.address, kind: "start" })); pull(); return current !== null; }
      catch { stop("native-viewer-transport-failed"); return false; }
    },
    async stop() { stop(); },
    isRunning: () => current !== null && !disposed,
    auxiliaryDiagnostics:()=>current?{...current.auxiliary.counts,native:current.auxiliary.nativeCounts}:null,
    dispose() { stop("native-viewer-disposed"); disposed = true; unlisten(); unrecur(); },
  };
}
