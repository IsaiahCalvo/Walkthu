"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { IndoorSessionJournal, IndoorTrackingEngine, type IndoorTrackingEvent } from "@walkthrough/shared";
import { createWebXRProvider } from "./webxr-provider";
import { trackingMarkerInViewport, trackingPageAtPoint, type TrackingAssetIds } from "./page-location";

const messages: Record<string, string> = {
  "no-location-fix": "Confirm where you are on the plan.",
  "no-fresh-qualified-provider-pose": "Position unavailable. Your last confirmation is saved.",
  "two-current-location-fixes-and-floor-continuity-required": "Confirm a second position on this page after moving to align camera motion.",
  "physical-floor-reconfirmation-needed": "Level uncertain. Confirm where you are again.",
  "conditional-two-fix-plan-registration": "Experimental camera estimate · accuracy unknown",
  "current-location-reconfirmation-needed": "Confirm where you are before continuing.",
  "tracking-paused": "Location tracking paused. Audio is independent.",
};

export function IndoorTrackingPanel({ viewportRef, assetIds, enabled, suspended, fixing, onFixingChange }: {
  viewportRef: RefObject<HTMLDivElement | null>; assetIds: TrackingAssetIds;
  enabled: boolean; suspended: boolean; fixing: boolean; onFixingChange: (fixing: boolean) => void;
}) {
  const [session] = useState(() => {
    const origin = performance.now();
    const id = `indoor-${crypto.randomUUID()}`;
    return { origin, id, journal: new IndoorSessionJournal(id), engine: new IndoorTrackingEngine(
      id, { allowConditionalProviders: true, allowPredictedProviderPoses: true, allowReceiptTimedProviderPoses: true }) };
  });
  const [snapshot, setSnapshot] = useState(() => session.engine.snapshot(0));
  const [expanded, setExpanded] = useState(false);
  const setFixing = onFixingChange;
  const [differentLevel, setDifferentLevel] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraRunning, setCameraRunning] = useState(false);
  const [marker, setMarker] = useState<{ left: number; top: number } | null>(null);
  const provider = useRef<ReturnType<typeof createWebXRProvider> | null>(null);
  const level = useRef<string | null>(null);
  const sequence = useRef(0);
  const mounted = useRef(false);
  const currentAssets = useRef(assetIds);
  useEffect(() => { currentAssets.current = assetIds; }, [assetIds]);
  const now = () => Math.max(0, performance.now() - session.origin);
  const envelope = () => { const at = now(); return { eventId: `${session.id}:user:${++sequence.current}`,
    receivedSessionMs: at, clock: { id: "browser-performance", epoch: session.id, value: performance.now(),
      unit: "ms" as const, semantics: "receipt-only" as const, mappedSessionMs: null, mappingErrorMs: null } }; };
  const send = (event: IndoorTrackingEvent) => { const decision = session.engine.accept(event);
    session.journal.append(event, decision); return decision; };

  useEffect(() => {
    mounted.current = true;
    const poll = window.setInterval(() => {
      const next = session.engine.snapshot(Math.max(0, performance.now() - session.origin));
      setSnapshot(next);
      setCameraRunning(provider.current?.isRunning() ?? false);
      setMarker(viewportRef.current && next.pageEstimate ?
        trackingMarkerInViewport(viewportRef.current, currentAssets.current, next.pageEstimate) : null);
    }, 200);
    return () => { mounted.current = false; window.clearInterval(poll); void provider.current?.stop(); };
  }, [session, viewportRef]);

  useEffect(() => {
    if (!enabled || suspended) onFixingChange(false);
  }, [enabled, suspended, onFixingChange]);

  useEffect(() => {
    // Asset revisions invalidate registrations; signed-URL refreshes do not.
    for (const [documentId, assetId] of Object.entries(assetIds)) {
      const at = Math.max(0, performance.now() - session.origin);
      const event: IndoorTrackingEvent = { eventId: `${session.id}:asset:${++sequence.current}`, receivedSessionMs: at,
        clock: { id: "browser-performance", epoch: session.id, value: performance.now(), unit: "ms",
          semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null }, kind: "plan-asset-current", documentId, assetId };
      session.journal.append(event, session.engine.accept(event));
    }
  }, [assetIds, session]);

  useEffect(() => {
    if (!enabled) void provider.current?.stop();
  }, [enabled]);

  async function startCamera() {
    if (!enabled || suspended || cameraStarting || snapshot.mode !== "tracking") return;
    if (!provider.current) provider.current = createWebXRProvider({ nowSessionMs: now,
      timeOriginPerformanceMs: session.origin, overlayRoot: viewportRef.current?.closest<HTMLElement>('[data-testid="walkthrough-viewer"]') ?? viewportRef.current ?? undefined,
      onEvent: event => { if (mounted.current) send(event); } });
    setCameraStarting(true);
    try { await provider.current.start(); }
    finally { if (mounted.current) setCameraStarting(false); }
  }

  function confirm(clientX: number, clientY: number) {
    if (!enabled || suspended || !fixing || !viewportRef.current) return;
    const page = trackingPageAtPoint(viewportRef.current, assetIds, clientX, clientY);
    if (!page) return;
    const physicalFloorId = !level.current || differentLevel ? `level-${crypto.randomUUID()}` : level.current;
    const result = send({ ...envelope(), kind: "confirm-location", page, physicalFloorId });
    if (result.accepted) { level.current = physicalFloorId; setFixing(false); setDifferentLevel(false); }
  }

  function saveLocalSession() {
    const { records, ...metadata } = session.journal.export();
    const payload = { format: "walkthu-indoor-session/v1", ...metadata,
      snapshot: session.engine.snapshot(now()), events: records.map(({ sequence, rawEvent, decision }) => ({ sequence, event: rawEvent, decision })) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload)], { type: "application/json" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "walkthu-indoor-session.json";
    anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const activeFixing = fixing && enabled && !suspended;
  if (!enabled || suspended) return null;
  return <>
    {marker && snapshot.pageEstimate && assetIds[snapshot.pageEstimate.documentId] === snapshot.pageEstimate.assetId && <div aria-label="Experimental estimated location" className="pointer-events-none absolute z-30 h-5 w-5 rounded-full border-2 border-dashed border-white bg-blue-500 shadow-lg"
      style={{ left: marker.left, top: marker.top, transform: "translate(-50%, -50%)" }} />}
    {activeFixing && <div data-testid="physical-location-picker" role="button" tabIndex={0}
      aria-label="Tap your current physical position on a plan" className="absolute inset-0 z-[45] pointer-events-auto cursor-crosshair touch-none"
      onPointerDown={event => { event.preventDefault(); event.stopPropagation(); }}
      onClick={event => { event.stopPropagation(); confirm(event.clientX, event.clientY); }}
      onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); setFixing(false); } }} />}
    <section aria-label="Indoor location" className={`pointer-events-auto absolute right-3 z-[50] w-64 max-w-[calc(100%-24px)] rounded-xl border border-white/10 bg-[var(--bg-elev-1)] p-3 shadow-xl ${activeFixing ? "bottom-3" : "top-3"}`}
      onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
      <button type="button" aria-expanded={expanded} className="flex w-full items-center justify-between text-sm font-medium"
        onClick={() => setExpanded(value => !value)}>Location <span className="text-xs text-[var(--text-muted)]">{expanded ? "−" : "+"}</span></button>
      {activeFixing && <div className="mt-2 space-y-2 text-xs"><p>Tap your present position on a plan.</p>
        {snapshot.lastConfirmedFix && <label className="flex min-h-8 items-center gap-2"><input type="checkbox" checked={differentLevel}
          onChange={event => setDifferentLevel(event.target.checked)} />I moved to a different physical level</label>}
        <button type="button" className="min-h-8 underline" onClick={() => { setFixing(false); setDifferentLevel(false); }}>Cancel selection</button>
      </div>}
      {expanded && !activeFixing && <div className="mt-2 space-y-2 text-xs">
        <p role="status">{messages[snapshot.reason] ?? (snapshot.lastConfirmedFix ? "Location confirmed. Motion estimate unavailable." : "Confirm where you are on the plan.")}</p>
        <button type="button" className="min-h-10 w-full rounded-lg bg-[var(--accent)] px-3 text-white"
          disabled={snapshot.mode !== "tracking"} onClick={() => { setDifferentLevel(false); setFixing(!fixing); }}>{activeFixing ? "Cancel location selection" : "I am here"}</button>
        <div className="flex gap-2">
          <button type="button" disabled={cameraStarting || cameraRunning || snapshot.mode !== "tracking"} onClick={() => void startCamera()}
            className="min-h-10 flex-1 rounded-lg border border-white/15 px-2 disabled:opacity-50">{cameraStarting ? "Starting…" : "Camera motion"}</button>
          <button type="button" onClick={() => { void provider.current?.stop(); setFixing(false); send({ ...envelope(), kind: "tracking-control", action: snapshot.mode === "paused" ? "resume" : "pause" }); }}
            className="min-h-10 rounded-lg border border-white/15 px-2">{snapshot.mode === "paused" ? "Resume" : "Pause"}</button>
        </div>
        <button type="button" className="min-h-8 underline" onClick={saveLocalSession}>Save local session</button>
        <p className="text-[var(--text-muted)]">Camera motion is optional and experimental. Two location confirmations on the same page align it to that page. No recording is uploaded.</p>
        {snapshot.localPose?.timeBasis === "receipt-only" && <p className="text-[var(--text-muted)]">Source timing unavailable; receipt age only.</p>}
        {snapshot.signalStatus.vio && <p className="text-[var(--text-muted)]">{snapshot.signalStatus.vio.status === "unsupported" ? "Camera motion is unavailable on this browser." : snapshot.signalStatus.vio.status === "denied" ? "Camera permission was denied." : snapshot.signalStatus.vio.status === "failed" ? "Camera motion failed. Confirm your position manually." : snapshot.signalStatus.vio.status === "available" ? "Camera motion connected." : "Camera position is currently unknown."}</p>}
      </div>}
    </section>
  </>;
}
