import type { IndoorTrackingEvent } from "@walkthrough/shared";
import type { NativeSourceEvent, NativeViewerAddress, NativeViewerPacket } from "../../../../web/src/components/viewer/indoor-tracking/native-provider-protocol";
import { auxiliaryAddressMatches, auxiliaryEncoded, NATIVE_AUXILIARY_CREDIT_MS, NATIVE_AUXILIARY_SCHEMA, type NativeAuxiliaryDelivery } from "../../../../../experiments/native-auxiliary-adapter/transport";
import {createNativeAuxiliaryAdapter} from "../../../../../experiments/native-auxiliary-adapter/adapter";

const SCHEMA = "walkthu-native-viewer/v1";
const MAX_BYTES = 32 * 1024;
const object = (value: unknown): Record<string, unknown> | null => value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
const id = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= 256;
export type NativeViewerRequest = Readonly<NativeViewerAddress>;
export type NativeViewerProviderPortProps = {
  request: NativeViewerRequest;
  /** Supply only the existing checked native component/provider. No camera lease string is accepted. */
  onEvent(event: IndoorTrackingEvent, diagnostic: unknown): void;
  /** Independent optional journal transport; never a pose grant or backend ACK. */
  onAuxiliary?(delivery: NativeAuxiliaryDelivery): void;
  /** All current default-source capability checks settled without a usable module. */
  onUnavailable?(): void;
  onClose(): void;
};
function encoded(value: unknown): string | null {
  try {
    const text = JSON.stringify(value);
    if (text.length > MAX_BYTES) return null;
    let bytes = 0;
    for (let i = 0; i < text.length; i++) {
      const code = text.codePointAt(i)!;
      bytes += code <= 127 ? 1 : code <= 2047 ? 2 : code <= 65535 ? 3 : 4;
      if (code > 65535) i++;
    }
    return bytes <= MAX_BYTES ? text : null;
  } catch { return null; }
}
const literal = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

/** Nonces route one trusted HTTPS document; they are not hardware/camera-release proof.
 * A fresh web pull receives only the next native callback, never a cached pose.
 */
export class NativeViewerHostBridge {
  private readonly target: URL;
  private currentUrl: string;
  private nonce: string | null = null;
  private ready = false;
  private active = true;
  private disposed = false;
  private request: NativeViewerRequest | null = null;
  private grant: { id: string; sequence: number } | null = null;
  private lastPull = 0;
  private sourceEpoch: string | null = null;
  private retired = new Set<string>();
  private auxiliaryGrant: { id:string; sequence:number; received:number } | null = null;
  private auxiliarySequence = 0;
  private auxiliaryLastClock: number | null = null;
  private auxiliaryEpoch: string | null = null;
  private auxiliaryClosed = false;
  private auxiliaryCounts = { dropped:0, failed:0, unknown:0 };
  constructor(private readonly options: {
    viewerUrl: string; ownerId: string; walkthroughId: string; readOnly?: boolean;
    providerPortAvailable: boolean; nonce(): string; inject(script: string): void;
    onRequest(request: NativeViewerRequest | null): void;
    nowMs?(): number;
  }) {
    this.target = new URL(options.viewerUrl); this.currentUrl = this.target.href;
    if (this.target.protocol !== "https:" || this.target.username || this.target.password ||
      !id(options.ownerId) || !id(options.walkthroughId) ||
      this.target.pathname !== `/walkthroughs/${encodeURIComponent(options.walkthroughId)}`) throw new TypeError("A current HTTPS walkthrough URL and owner scope are required");
  }
  allowedNavigation(url: string): boolean {
    try {
      const next = new URL(url);
      return next.protocol === "https:" && !next.username && !next.password && next.origin === this.target.origin &&
        (next.pathname === this.target.pathname || next.pathname === "/auth" || next.pathname === "/auth/callback" || next.pathname === "/");
    } catch { return false; }
  }
  beginNavigation(url: string): boolean {
    this.retire("native-viewer-navigation"); this.ready = false; this.nonce = null; this.retired.clear();
    if (this.disposed || !this.allowedNavigation(url)) return false;
    this.currentUrl = new URL(url).href;
    const nonce = this.options.nonce();
    if (!id(nonce) || nonce.length < 32) throw new Error("Native secure navigation nonce unavailable");
    this.nonce = nonce;
    return true;
  }
  /** History API changes may not produce load events. Query/hash/page browsing
   * within the current URL scope preserves the native request and registration. */
  navigationChanged(url: string, loading: boolean): string | null {
    if (this.disposed) return null;
    let next: URL;
    try { next = new URL(url); } catch { this.fail(); return null; }
    const previous = new URL(this.currentUrl);
    if (!this.allowedNavigation(url)) { this.fail(); this.currentUrl = next.href; return null; }
    if (next.origin !== previous.origin || next.pathname !== previous.pathname) {
      if (!this.beginNavigation(url)) return null;
    } else this.currentUrl = next.href;
    return loading ? null : this.loaded(url);
  }
  loaded(url: string): string | null {
    if (this.disposed || new URL(url).href !== this.currentUrl || !this.allowedNavigation(url)) return null;
    this.ready = true;
    return this.descriptorScript();
  }
  private descriptorScript(): string | null {
    if (!this.ready) return null;
    const descriptor = this.active && !this.options.readOnly && this.nonce && new URL(this.currentUrl).pathname === this.target.pathname ?
      { schema: SCHEMA, origin: this.target.origin, navigationNonce: this.nonce, ownerId: this.options.ownerId, walkthroughId: this.options.walkthroughId } : null;
    return `window.__WALKTHU_NATIVE_VIEWER_V1__=${literal(descriptor)};true;`;
  }
  private send(packet: NativeViewerPacket) {
    if (!this.ready || this.disposed || new URL(this.currentUrl).pathname !== this.target.pathname) return false;
    const text = encoded(packet);
    if (text === null) return false;
    try {
      this.options.inject(`window.dispatchEvent(new MessageEvent("message",{data:${literal(text)},origin:${literal(this.target.origin)},source:window}));true;`);
      return true;
    } catch { this.ready = false; return false; }
  }
  private matches(row: Record<string, unknown>, request: NativeViewerRequest) {
    return row.schema === SCHEMA && row.ownerId === request.ownerId && row.walkthroughId === request.walkthroughId &&
      row.navigationNonce === request.navigationNonce && row.requestId === request.requestId && row.webSessionId === request.webSessionId;
  }
  receive(data: string, url: string) {
    if (this.disposed) return;
    // A SPA may send its retiring web request before a navigation callback.
    // Retire the camera rather than silently ignoring a foreign document URL.
    let source: URL;
    try { source = new URL(url); } catch { this.fail(); return; }
    if (!this.allowedNavigation(url) || source.pathname !== this.target.pathname) { this.fail(); return; }
    if (!this.ready || !this.active || this.options.readOnly || !this.nonce ||
      new URL(this.currentUrl).pathname !== this.target.pathname || data.length > 4096) return;
    this.currentUrl = source.href;
    let row: Record<string, unknown> | null;
    try { row = object(JSON.parse(data)); } catch { return; }
    if (row && this.request && auxiliaryAddressMatches(row,this.request)) {
      if (row.kind !== "credit" || this.auxiliaryClosed || !id(row.creditId) || !Number.isSafeInteger(row.creditSequence) ||
        (row.creditSequence as number) <= this.auxiliarySequence) return;
      const at = this.options.nowMs?.() ?? performance.now();
      if (!Number.isFinite(at) || at < 0 || (this.auxiliaryLastClock !== null && at < this.auxiliaryLastClock)) { this.auxiliaryClosed=true;this.auxiliaryGrant=null;return; }
      this.auxiliaryLastClock=at;this.auxiliarySequence=row.creditSequence as number;
      this.auxiliaryGrant={id:row.creditId,sequence:this.auxiliarySequence,received:at};
      return;
    }
    if (!row || row.schema !== SCHEMA || row.ownerId !== this.options.ownerId || row.walkthroughId !== this.options.walkthroughId ||
      row.navigationNonce !== this.nonce || !id(row.requestId) || !id(row.webSessionId)) return;
    if (row.kind === "start") {
      if (this.request?.requestId === row.requestId || this.retired.has(row.requestId) || this.retired.size >= 64) return;
      this.retire("native-viewer-request-replaced");
      this.request = Object.freeze({ schema: SCHEMA, ownerId: this.options.ownerId, walkthroughId: this.options.walkthroughId,
        navigationNonce: this.nonce, requestId: row.requestId, webSessionId: row.webSessionId });
      this.lastPull = 0; this.sourceEpoch = null;
      this.auxiliaryGrant=null;this.auxiliarySequence=0;this.auxiliaryLastClock=null;this.auxiliaryEpoch=null;this.auxiliaryClosed=false;this.auxiliaryCounts={dropped:0,failed:0,unknown:0};
      if (!this.send({ ...this.request, kind: "ready", state: this.options.providerPortAvailable ? "unknown" : "unsupported",
        reason: this.options.providerPortAvailable ? "awaiting-explicit-native-start" : "native-provider-port-unavailable" })) {
        this.retire("native-viewer-transport-unavailable"); return;
      }
      if (this.options.providerPortAvailable) this.options.onRequest(this.request);
      else this.retire("native-provider-port-unavailable");
      return;
    }
    if (!this.request || !this.matches(row, this.request)) return;
    if (row.kind === "stop") { this.retire("native-viewer-web-stopped"); return; }
    if (row.kind !== "pull" || !id(row.pullId) || typeof row.pullSequence !== "number" || !Number.isSafeInteger(row.pullSequence) ||
      row.pullSequence <= this.lastPull) return;
    this.lastPull = row.pullSequence; this.grant = { id: row.pullId, sequence: row.pullSequence };
  }
  publishAuxiliary(request:NativeViewerRequest,delivery:NativeAuxiliaryDelivery):boolean {
    const count=(key:keyof typeof this.auxiliaryCounts)=>{this.auxiliaryCounts[key]=Math.min(Number.MAX_SAFE_INTEGER,this.auxiliaryCounts[key]+1);};
    // An old source must not change the current request's accounting either.
    if(this.disposed||this.request!==request||!this.ready||!this.active||this.options.readOnly)return false;
    if(this.auxiliaryClosed){count("unknown");return false;}
    const grant=this.auxiliaryGrant,at=this.options.nowMs?.()??performance.now();
    if(!grant){count("dropped");return false;}
    if(!Number.isFinite(at)||(this.auxiliaryLastClock!==null&&at<this.auxiliaryLastClock)||at<grant.received||at-grant.received>NATIVE_AUXILIARY_CREDIT_MS){this.auxiliaryGrant=null;count("dropped");return false;}
    this.auxiliaryLastClock=at;
    // Consume before injection: a synchronous receiver may issue its next credit.
    this.auxiliaryGrant=null;
    try{
      const fields=Object.getOwnPropertyDescriptors(delivery);
      if(Reflect.ownKeys(fields).some(k=>typeof k!=="string")||Object.keys(fields).sort().join(" ")!=="nativeResult sourceBatch sourceOwner sourceReceipt"||Object.values(fields).some(d=>!("value"in d))){count("failed");return false;}
      // Check the controller-shaped batch/owner before any native serialization.
      // Unknown/vendor fields/accessors cannot leak through the optional channel.
      const validator=createNativeAuxiliaryAdapter(delivery.sourceOwner);
      const expected=validator.accept(delivery.sourceBatch,delivery.sourceReceipt,null);validator.close();
      if(expected.status!=="accepted"||auxiliaryEncoded(expected)!==auxiliaryEncoded(delivery.nativeResult)){count("failed");return false;}
      const text=auxiliaryEncoded(delivery);if(text===null){count("failed");return false;}
      const owned=JSON.parse(text) as NativeAuxiliaryDelivery,epoch=owned.sourceOwner?.nativeSessionEpoch;
      if(!id(epoch)||owned.sourceOwner.ownerScope!==request.requestId||owned.sourceReceipt.nativeSessionEpoch!==epoch||
        owned.sourceBatch.sessionEpoch!==epoch||owned.nativeResult.status!=="accepted"){count("failed");return false;}
      if(this.auxiliaryEpoch!==null&&this.auxiliaryEpoch!==epoch){this.auxiliaryClosed=true;count("unknown");return false;}
      this.auxiliaryEpoch=epoch;
      const packet=auxiliaryEncoded({...request,schema:NATIVE_AUXILIARY_SCHEMA,kind:"batch",creditId:grant.id,creditSequence:grant.sequence,nativeSessionEpoch:epoch,delivery:owned,transport:{...this.auxiliaryCounts}});
      if(packet===null){count("failed");return false;}
      this.options.inject(`window.dispatchEvent(new MessageEvent("message",{data:${literal(packet)},origin:${literal(this.target.origin)},source:window}));true;`);
      return true;
    }catch{count("failed");return false;}
  }
  auxiliaryDiagnostics(){return Object.freeze({...this.auxiliaryCounts});}
  publish(request: NativeViewerRequest, event: IndoorTrackingEvent, diagnostic: unknown) {
    if (this.disposed || this.request !== request || !this.ready || !this.active || this.options.readOnly ||
      (event.kind !== "provider-pose" && !(event.kind === "signal-status" && event.signal === "vio"))) return false;
    const copied = encoded({ event, diagnostic });
    if (copied === null) {
      this.send({ ...request, kind: "loss", reason: "native-viewer-packet-over-cap" });
      if (!this.ready) this.retire("native-viewer-transport-unavailable");
      return false;
    }
    const owned = JSON.parse(copied) as { event: NativeSourceEvent; diagnostic: Record<string, unknown> | null };
    if ((event.kind === "provider-pose" && event.pose.tracking !== "tracking") || (event.kind === "signal-status" && event.status !== "available")) {
      this.grant = null;
      const delivered = this.send({ ...request, kind: "loss", reason: "native-viewer-source-lost", nativeEvent: owned.event, diagnostic: owned.diagnostic });
      if (!delivered && !this.ready) this.retire("native-viewer-transport-unavailable");
      return delivered;
    }
    const raw = object(object(diagnostic)?.raw), epoch = raw?.sessionEpoch;
    if (!this.grant || !id(epoch)) return false;
    if (this.sourceEpoch !== null && epoch !== this.sourceEpoch) { this.retire("native-viewer-source-session-changed"); return false; }
    this.sourceEpoch = epoch;
    const grant = this.grant; this.grant = null;
    const delivered = this.send({ ...request, kind: "event", pullId: grant.id, pullSequence: grant.sequence, nativeSessionEpoch: epoch,
      nativeEvent: owned.event, diagnostic: owned.diagnostic });
    if (!delivered) {
      this.send({ ...request, kind: "loss", reason: "native-viewer-event-undelivered" });
      if (!this.ready) this.retire("native-viewer-transport-unavailable");
    }
    return delivered;
  }
  unavailable(request: NativeViewerRequest): boolean {
    if (this.disposed || this.request !== request || !this.ready || !this.active || this.options.readOnly ||
      new URL(this.currentUrl).pathname !== this.target.pathname) return false;
    const sent = this.send({ ...request, kind: "ready", state: "unsupported", reason: "native-provider-capabilities-unavailable" });
    // The injected response can synchronously make the web consumer stop.
    if (this.request === request) this.retire("native-provider-capabilities-unavailable");
    return sent;
  }
  close(request: NativeViewerRequest) { if (request === this.request) this.retire("native-viewer-native-closed"); }
  private retire(reason: string) {
    const request = this.request;
    this.request = null; this.grant = null; this.sourceEpoch = null;
    this.auxiliaryGrant=null;this.auxiliaryEpoch=null;this.auxiliaryClosed=true;
    if (request) {
      if (this.retired.size < 64) this.retired.add(request.requestId);
      this.send({ ...request, kind: "ended", reason });
      this.options.onRequest(null);
    }
  }
  setAppActive(active: boolean) {
    if (active === this.active) return;
    if (!active) this.retire("native-viewer-app-inactive");
    this.active = active;
    if (active && !this.disposed) {
      const nonce = this.options.nonce();
      if (!id(nonce) || nonce.length < 32) throw new Error("Native secure navigation nonce unavailable");
      this.nonce = nonce; this.retired.clear();
    }
    const script = this.descriptorScript(); if (script) this.options.inject(script);
  }
  fail() { this.retire("native-viewer-document-unavailable"); this.ready = false; this.nonce = null; }
  dispose() { this.retire("native-viewer-host-disposed"); this.disposed = true; this.ready = false; }
}
