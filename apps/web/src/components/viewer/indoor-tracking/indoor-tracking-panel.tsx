"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { IndoorSessionJournal, IndoorTrackingEngine, IndoorTranslationDirection, type IndoorClock, type IndoorPose, type IndoorTrackingEvent, type TranslationDirection } from "@walkthrough/shared";
import { createWebXRProvider } from "./webxr-provider";
import { appendNativeAuxiliaryBatch } from "./native-auxiliary-decoder";
import { createNativeViewerProvider } from "./native-provider";
import { createBrowserGaugeController } from "./browser-gauge/controller";
import type { BrowserGaugeController, BrowserGaugeState } from "./browser-gauge/types";
import { createCameraObservations } from "./camera-observations";
import { createBrowserMotionObservations } from "./browser-motion-observations";
import type { VisualFeatureResult } from "../../../../../../experiments/visual-features/tracker.js";
import type { PhysicalLevelControls } from "../physical-levels/use-physical-levels";
import { useSessionArchive } from "./session-archive";
import { SessionArchiveControls } from "./session-archive-controls";
import type { ArchiveScope } from "./session-archive-store";
import { LevelSelect } from "../physical-levels/level-select";
import { trackingMarkerInViewport, trackingMovementInViewport, trackingPageAtPoint, type TrackingAssetIds } from "./page-location";

const messages: Record<string, string> = {
  "no-location-fix": "Confirm where you are on the plan.",
  "no-fresh-qualified-provider-pose": "Position unavailable. Your last confirmation is saved.",
  "physical-floor-reconfirmation-needed": "Level uncertain. Confirm where you are again.",
  "conditional-two-fix-plan-registration": "Experimental camera estimate · accuracy unknown",
  "current-location-reconfirmation-needed": "Confirm where you are before continuing.",
  "tracking-paused": "Location tracking paused. Audio is independent.",
};

type BrowserGaugePresentation = {
  ownerId: string; walkthroughId: string; state: BrowserGaugeState;
  marker: { left: number; top: number } | null;
};

function movementSourceContext(pose: Pick<IndoorPose, "providerId" | "frameId" | "frameEpoch">, clock: IndoorClock): string | null {
  const ids = [pose.providerId, pose.frameId, pose.frameEpoch, clock.id, clock.epoch];
  if (!ids.every(value => typeof value === "string" && value.length > 0 && value.length <= 256)) return null;
  return JSON.stringify([...ids, clock.unit, clock.semantics]);
}

export function IndoorTrackingPanel({ viewportRef, assetIds, enabled, suspended, fixing, onFixingChange, physicalLevels, archiveScope }: {
  archiveScope?: ArchiveScope;
  physicalLevels?: PhysicalLevelControls;
  viewportRef: RefObject<HTMLDivElement | null>; assetIds: TrackingAssetIds;
  enabled: boolean; suspended: boolean; fixing: boolean; onFixingChange: (fixing: boolean) => void;
}) {
  const [session] = useState(() => {
    const origin = performance.now();
    const id = `indoor-${crypto.randomUUID()}`;
    return { origin, id, journal: new IndoorSessionJournal(id), movement: new IndoorTranslationDirection(), engine: new IndoorTrackingEngine(
      id, { allowConditionalProviders: true, allowPredictedProviderPoses: true, allowReceiptTimedProviderPoses: true }) };
  });
  const archive = useSessionArchive({ scope: archiveScope, journal: session.journal, diagnostic: () => {
    const queryAtSessionMs = Math.max(0, performance.now() - session.origin);
    return { queryAtSessionMs, snapshot: session.engine.snapshot(queryAtSessionMs) };
  } });
  const appendRecording = archive.append;
  const [snapshot, setSnapshot] = useState(() => session.engine.snapshot(0));
  const [expanded, setExpanded] = useState(false);
  const setFixing = onFixingChange;
  const [differentLevel, setDifferentLevel] = useState(false);
  const [selectedLevel, setSelectedLevel] = useState("");
  const [fixNotice, setFixNotice] = useState<string | null>(null);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraRunning, setCameraRunning] = useState(false);
  const [observationsRunning, setObservationsRunning] = useState(false);
  const [motionRunning, setMotionRunning] = useState(false);
  const [observationsStarting, setObservationsStarting] = useState(false);
  const [featureSummary, setFeatureSummary] = useState<{ state: string; count: number } | null>(null);
  const [browserPresentation, setBrowserPresentation] = useState<BrowserGaugePresentation | null>(null);
  const browserGaugeOwner = useRef<{ ownerId: string; walkthroughId: string } | null>(null);
  const browserGauge = useRef<BrowserGaugeController | null>(null);
  const [marker, setMarker] = useState<{ left: number; top: number } | null>(null);
  const direction = useRef<TranslationDirection | null>(null);
  const directionSource = useRef<string | null>(null);
  const blockedDirectionSource = useRef<string | null>(null);
  const [movement, setMovement] = useState<{ left: number; top: number; angleDeg: number } | null>(null);
  const provider = useRef<ReturnType<typeof createWebXRProvider> | ReturnType<typeof createNativeViewerProvider> | null>(null);
  const nativeProvider = useRef<ReturnType<typeof createNativeViewerProvider> | null>(null);
  const [nativeHostAvailable, setNativeHostAvailable] = useState(false);
  const observations = useRef<ReturnType<typeof createCameraObservations> | null>(null);
  const motion = useRef<ReturnType<typeof createBrowserMotionObservations> | null>(null);
  const latestFeatures = useRef<VisualFeatureResult | null>(null);
  const level = useRef<string | null>(null);
  const sequence = useRef(0);
  const mounted = useRef(false);
  const receiving = useRef({ enabled, readOnly: archiveScope?.readOnly !== false, ownerId: archiveScope?.ownerId, walkthroughId: archiveScope?.walkthroughId });
  // Page-link focus hides interactions, not the physical source. Ownership changes
  // still retire ingress at commit before a queued native message can arrive.
  useLayoutEffect(() => { receiving.current = { enabled, readOnly: archiveScope?.readOnly !== false, ownerId: archiveScope?.ownerId, walkthroughId: archiveScope?.walkthroughId }; }, [enabled, archiveScope?.readOnly, archiveScope?.ownerId, archiveScope?.walkthroughId]);
  const currentAssets = useRef(assetIds);
  useEffect(() => { currentAssets.current = assetIds; }, [assetIds]);
  const presentBrowserGauge = useCallback((scope: { ownerId: string; walkthroughId: string }, state: BrowserGaugeState) => {
    const viewport = viewportRef.current;
    // DOM measurements belong to external controller events/polling, never render.
    const marker = state.point && viewport ? trackingMarkerInViewport(viewport, currentAssets.current, state.point) : null;
    setBrowserPresentation({ ...scope, state, marker });
  }, [viewportRef]);
  const now = () => Math.max(0, performance.now() - session.origin);
  const envelope = () => { const at = now(); return { eventId: `${session.id}:user:${++sequence.current}`,
    receivedSessionMs: at, clock: { id: "browser-performance", epoch: session.id, value: performance.now(),
      unit: "ms" as const, semantics: "receipt-only" as const, mappedSessionMs: null, mappingErrorMs: null } }; };
  const send = useCallback((event: IndoorTrackingEvent) => {
    const decision = session.engine.accept(event);
    if (decision.accepted) {
      const observed = session.movement.observe(event, Math.max(0, performance.now()-session.origin));
      const context = event.kind === "provider-pose" ? movementSourceContext(event.pose, event.clock) : null;
      if (event.kind === "provider-pose") directionSource.current = context;
      // Auxiliary readings neither withdraw translation nor renew its original
      // endpoint. Explicit resets and provider unknowns still replace it.
      if (context !== null && context === blockedDirectionSource.current) {
        direction.current = null;
        setMovement(null);
      } else if (observed.reason !== "not-a-provider-position") {
        direction.current = observed;
        if (observed.state !== "conditional") setMovement(null);
      }
    } else if (event.kind === "provider-pose" &&
        ["nonincreasing-provider-source-time", "nonincreasing-predicted-target-time"].includes(decision.reason)) {
      const context = movementSourceContext(event.pose, event.clock);
      // A validated order failure withdraws only this active source's arrow.
      // Never feed the inadmissible packet into the translation estimator.
      if (context !== null && context === directionSource.current) {
        blockedDirectionSource.current = context;
        direction.current = null;
        setMovement(null);
      }
    }
    appendRecording(event, decision); return decision;
  }, [session, appendRecording]);

  useEffect(() => {
    mounted.current = true;
    const poll = window.setInterval(() => {
      const next = session.engine.snapshot(Math.max(0, performance.now() - session.origin));
      setSnapshot(next);
      setCameraRunning(provider.current?.isRunning() ?? false);
      setNativeHostAvailable(nativeProvider.current?.available() ?? false);
      setObservationsRunning(observations.current?.isRunning() ?? false);
      setMotionRunning(motion.current?.isRunning() ?? false);
      const gauge = browserGauge.current, scope = browserGaugeOwner.current;
      if (gauge && scope) presentBrowserGauge(scope, gauge.snapshot());
      const features = latestFeatures.current;
      setFeatureSummary(features ? { state: features.state,
        count: features.state === "seeded" ? features.quality.seeded : features.quality.retained } : null);
      setMovement(viewportRef.current ? trackingMovementInViewport(viewportRef.current, currentAssets.current, next, direction.current) : null);
      setMarker(viewportRef.current && next.pageEstimate ?
        trackingMarkerInViewport(viewportRef.current, currentAssets.current, next.pageEstimate) : null);
    }, 200);
    return () => { mounted.current = false; browserGauge.current?.close(); window.clearInterval(poll); void provider.current?.stop(); void observations.current?.stop(); motion.current?.stop(); };
  }, [session, viewportRef, presentBrowserGauge]);

  useLayoutEffect(() => {
    const ownerId = archiveScope?.ownerId, walkthroughId = archiveScope?.walkthroughId;
    if (!enabled || !ownerId || !walkthroughId || archiveScope?.readOnly !== false) return;
    const native = createNativeViewerProvider({ scope: { ownerId, walkthroughId }, webSessionId: session.id,
      nowSessionMs: () => Math.max(0, performance.now()-session.origin),
      canReceive: () => mounted.current && receiving.current.enabled && !receiving.current.readOnly &&
        session.engine.snapshot(Math.max(0, performance.now()-session.origin)).mode === "tracking",
      onEvent: event => { if (mounted.current) send(event); },
      onAuxiliary: event => { if (mounted.current) appendNativeAuxiliaryBatch(event, value => session.engine.accept(value), appendRecording); } });
    nativeProvider.current = native;
    return () => { native.dispose(); if (nativeProvider.current === native) nativeProvider.current = null;
      if (provider.current === native) provider.current = null; };
  }, [enabled, archiveScope?.ownerId, archiveScope?.walkthroughId, archiveScope?.readOnly, session, send, appendRecording]);

  useLayoutEffect(() => {
    const ownerId = archiveScope?.ownerId, walkthroughId = archiveScope?.walkthroughId;
    if (!enabled || archiveScope?.readOnly !== false || !ownerId || !walkthroughId) return;
    const scope = Object.freeze({ ownerId, walkthroughId });
    const owner = Object.freeze({ ownerId, walkthroughId, sessionId: session.id, ownerEpoch: `browser-gauge-${crypto.randomUUID()}` });
    const controller = createBrowserGaugeController({ owner, nowPerformance: () => performance.now(),
      isCurrent: () => mounted.current && receiving.current.enabled && !receiving.current.readOnly &&
        receiving.current.ownerId === ownerId && receiving.current.walkthroughId === walkthroughId,
      onChange: state => { if (mounted.current && browserGauge.current === controller) presentBrowserGauge(scope, state); } });
    browserGauge.current = controller; browserGaugeOwner.current = scope;
    controller.setPhysicalLevel(level.current);
    return () => {
      // Closing emits the real withdrawal while this owner is still attached.
      // A same-owner readonly/disabled roundtrip must not revive its old marker.
      controller.close();
      if (browserGauge.current === controller) { browserGauge.current = null; browserGaugeOwner.current = null; }
      void observations.current?.stop(); observations.current = null; latestFeatures.current = null;
    };
  }, [enabled, archiveScope?.ownerId, archiveScope?.walkthroughId, archiveScope?.readOnly, session, presentBrowserGauge]);

  const browserAssets = useRef(assetIds);
  useLayoutEffect(() => {
    if (JSON.stringify(browserAssets.current) !== JSON.stringify(assetIds)) browserGauge.current?.resetRegistration();
    browserAssets.current = assetIds;
  }, [assetIds]);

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
      appendRecording(event, session.engine.accept(event));
    }
  }, [assetIds, session, appendRecording]);

  useEffect(() => {
    if (!enabled || archiveScope?.readOnly) {
      void nativeProvider.current?.stop();
      if (!enabled) { void provider.current?.stop(); void observations.current?.stop(); motion.current?.stop(); latestFeatures.current = null; }
    }
  }, [enabled, archiveScope?.readOnly]);

  async function startCamera() {
    if (!enabled || suspended || cameraStarting || snapshot.mode !== "tracking") return;
    if (nativeProvider.current?.available()) {
      if (provider.current && provider.current !== nativeProvider.current) await provider.current.stop();
      provider.current = nativeProvider.current;
    }
    if (!provider.current) provider.current = createWebXRProvider({ nowSessionMs: now,
      timeOriginPerformanceMs: session.origin, overlayRoot: viewportRef.current?.closest<HTMLElement>('[data-testid="walkthrough-viewer"]') ?? viewportRef.current ?? undefined,
      onEvent: event => { if (mounted.current) send(event); } });
    setCameraStarting(true);
    try { await provider.current.start(); }
    finally { if (mounted.current) setCameraStarting(false); }
  }

  async function startObservations() {
    if (!enabled || suspended || observationsStarting || snapshot.mode !== "tracking") return;
    const ownerId = archiveScope?.ownerId, walkthroughId = archiveScope?.walkthroughId;
    const currentCapture = () => mounted.current && receiving.current.enabled &&
      receiving.current.ownerId === ownerId && receiving.current.walkthroughId === walkthroughId &&
      (ownerId === undefined || !receiving.current.readOnly);
    if (!observations.current) observations.current = createCameraObservations({ nowSessionMs: now,
      outputProfile: browserGauge.current ? "tracking320-v1" : "bounded640-v1",
      onSource: source => { if (currentCapture()) browserGauge.current?.captureSource(source); },
      onFeatureFrame: (frame, features) => { if (currentCapture()) browserGauge.current?.deliver(frame, features); },
      timeOriginPerformanceMs: session.origin,
      onEvent: event => { if (currentCapture()) {
        const status = event.cameraObservation.status;
        if (status && status.status !== "available") {
          latestFeatures.current = null;
          if (["camera-duplicate-presentation-frame", "camera-frame-dropped-backpressure"].includes(status.reason)) browserGauge.current?.invalidateCurrent(status.reason);
          else browserGauge.current?.sourceLost(status.reason);
        }
        send(event);
      } },
      onFeatures: features => { if (currentCapture()) latestFeatures.current = features; } });
    if (!motion.current) motion.current = createBrowserMotionObservations({ nowSessionMs: now,
      onEvent: event => { if (mounted.current) send(event); } });
    latestFeatures.current = null;
    setObservationsStarting(true);
    // Both permission paths begin in the explicit click; motion failure never blocks camera.
    void motion.current.start();
    try { await observations.current.start(); }
    finally { if (mounted.current) setObservationsStarting(false); }
  }

  function confirm(clientX: number, clientY: number) {
    if (!enabled || suspended || !fixing || !viewportRef.current) return;
    const page = trackingPageAtPoint(viewportRef.current, assetIds, clientX, clientY);
    if (!page) return;
    const physicalFloorId = selectedLevel || (!level.current || differentLevel ? `level-${crypto.randomUUID()}` : level.current);
    if (selectedLevel && !physicalLevels?.levels.some(l => l.id === selectedLevel)) { setFixNotice("Choose an available level again."); return; }
    const bound = physicalLevels?.bindings[`${page.documentId}:${page.pageIndex}`];
    if (bound && bound.id !== physicalFloorId) { setFixNotice(`This sheet is assigned to ${bound.label}. Choose that level or review the sheet level in Link.`); return; }
    const result = send({ ...envelope(), kind: "confirm-location", page, physicalFloorId });
    if (result.accepted) {
      level.current = physicalFloorId;
      browserGauge.current?.setPhysicalLevel(physicalFloorId);
      const fixedCamera = browserGauge.current?.confirmHere(page, `${session.id}:browser-fix:${++sequence.current}`) ?? false;
      setFixing(false); setDifferentLevel(false);
      setFixNotice(browserGauge.current && !fixedCamera ? "Location saved. A recent camera sample was unavailable for alignment." : null);
    }
  }

  function saveLocalSession() {
    const { records, ...metadata } = session.journal.export();
    const payload = { format: "walkthu-indoor-session/v1", ...metadata,
      archiveFallback: { coverage: "recent-ring-tail", wholeSessionComplete: false },
      snapshot: session.engine.snapshot(now()), events: records.map(({ sequence, rawEvent, decision }) => ({ sequence, event: rawEvent, decision })) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload)], { type: "application/json" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "walkthu-indoor-session.json";
    anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const activeFixing = fixing && enabled && !suspended;
  const nativePoseAvailable = snapshot.availableProviderIds.some(id => id === "android-arcore-conditional" || id === "basalt-observer-conditional" || id === "original-flow-observer-conditional");
  const instruction = snapshot.state === "awaiting-provider" && snapshot.lastConfirmedFix ?
    "Location saved. Camera alignment is waiting." :
    snapshot.state === "awaiting-registration" || snapshot.state === "no-fix" ?
    snapshot.registrationProgress === "needs-first-fix" ? "Camera motion ready. Confirm where you are now." :
      snapshot.registrationProgress === "needs-separated-fix" ? "Move, then confirm a second position on the same page." :
        snapshot.state === "awaiting-registration" ? "Camera position cannot be aligned yet. Confirm your position manually." : null : null;
  const browserAlignmentEnabled = enabled && archiveScope?.readOnly === false && !!archiveScope.ownerId && !!archiveScope.walkthroughId;
  const browserVisible = browserAlignmentEnabled && browserPresentation?.ownerId === archiveScope?.ownerId &&
    browserPresentation?.walkthroughId === archiveScope?.walkthroughId ? browserPresentation : null;
  const browserGaugeState = browserVisible?.state;
  const browserPoint = browserGaugeState?.point;
  // This prop-only guard hides a replaced asset in the first commit, before effects.
  const browserMarker = browserPoint && assetIds[browserPoint.documentId] === browserPoint.assetId ? browserVisible?.marker : null;
  if (!enabled || suspended) return null;
  return <>
    {browserMarker && browserPoint && <div aria-label="Recent experimental camera estimate" title="Recent camera estimate · accuracy unknown"
      className="pointer-events-none absolute z-30 h-5 w-5 rounded-full border-2 border-dashed border-amber-200 bg-amber-500/70"
      style={{ left: browserMarker.left, top: browserMarker.top, transform: "translate(-50%, -50%)" }} />}
    {marker && snapshot.pageEstimate && assetIds[snapshot.pageEstimate.documentId] === snapshot.pageEstimate.assetId && <div aria-label="Experimental estimated location" className="pointer-events-none absolute z-30 h-5 w-5 rounded-full border-2 border-dashed border-white bg-blue-500 shadow-lg"
      style={{ left: marker.left, top: marker.top, transform: "translate(-50%, -50%)" }} />}
    {!activeFixing && movement && snapshot.pageEstimate && assetIds[snapshot.pageEstimate.documentId] === snapshot.pageEstimate.assetId && <div
      role="img" aria-label="Movement estimate" title="Conditional device translation · accuracy unknown"
      className="pointer-events-none absolute z-30 text-blue-300"
      style={{ left: movement.left, top: movement.top, transform: "translate(-50%, -50%)" }}>
      <svg aria-hidden="true" width="44" height="44" viewBox="-22 -22 44 44" style={{ transform: `rotate(${movement.angleDeg}deg)` }}>
        <path d="M 11 0 L 20 0 M 15 -4 L 20 0 L 15 4" fill="none" stroke="currentColor" strokeWidth="2" />
      </svg>
    </div>}
    {activeFixing && <div data-testid="physical-location-picker" role="button" tabIndex={0}
      aria-label="Tap your current physical position on a plan" className="absolute inset-0 z-[78] pointer-events-auto cursor-crosshair touch-none"
      onPointerDown={event => { event.preventDefault(); event.stopPropagation(); }}
      onClick={event => { event.stopPropagation(); confirm(event.clientX, event.clientY); }}
      onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); setFixing(false); } }} />}
    <section aria-label="Indoor location" className={`pointer-events-auto absolute right-3 z-[80] w-64 max-w-[calc(100%-24px)] rounded-xl border border-white/10 bg-[var(--bg-elev-1)] p-3 shadow-xl ${activeFixing ? "bottom-3" : "top-3"}`}
      onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
      <button type="button" aria-expanded={expanded} className="flex w-full items-center justify-between text-sm font-medium"
        onClick={() => setExpanded(value => !value)}>Location <span className="text-xs text-[var(--text-muted)]">{expanded ? "−" : "+"}</span></button>
      {activeFixing && <div className="mt-2 space-y-2 text-xs"><p>Tap your present position on a plan.</p>
        {physicalLevels && <LevelSelect catalog={physicalLevels} value={selectedLevel} emptyLabel="Current / unnamed level"
          onChange={id => { setSelectedLevel(id); setDifferentLevel(false); setFixNotice(null); }} />}
        {fixNotice && <p role="alert">{fixNotice}</p>}
        {snapshot.lastConfirmedFix && !selectedLevel && <label className="flex min-h-8 items-center gap-2"><input type="checkbox" checked={differentLevel}
          onChange={event => setDifferentLevel(event.target.checked)} />I moved to a different physical level</label>}
        <button type="button" className="min-h-8 underline" onClick={() => { setFixing(false); setDifferentLevel(false); }}>Cancel selection</button>
      </div>}
      {expanded && !activeFixing && <div className="mt-2 space-y-2 text-xs">
        <p role="status">{instruction ?? messages[snapshot.reason] ?? (snapshot.lastConfirmedFix ? "Location confirmed. Motion estimate unavailable." : "Confirm where you are on the plan.")}</p>
        <button type="button" className="min-h-10 w-full rounded-lg bg-[var(--accent)] px-3 text-white"
          disabled={snapshot.mode !== "tracking"} onClick={() => { setDifferentLevel(false); setSelectedLevel(physicalLevels?.levels.some(l => l.id === level.current) ? level.current! : ""); setFixNotice(null); setFixing(!fixing); }}>{activeFixing ? "Cancel location selection" : "I am here"}</button>
        <div className="flex gap-2">
          <button type="button" disabled={cameraStarting || cameraRunning || snapshot.mode !== "tracking"} onClick={() => void startCamera()}
            className="min-h-10 flex-1 rounded-lg border border-white/15 px-2 disabled:opacity-50">{cameraStarting ? "Starting…" : nativeHostAvailable ? "Native camera" : "Camera motion"}</button>
          <button type="button" onClick={() => { void provider.current?.stop(); void observations.current?.stop(); motion.current?.stop(); latestFeatures.current = null; setFixing(false); send({ ...envelope(), kind: "tracking-control", action: snapshot.mode === "paused" ? "resume" : "pause" }); }}
            className="min-h-10 rounded-lg border border-white/15 px-2">{snapshot.mode === "paused" ? "Resume" : "Pause"}</button>
        </div>
        {browserGaugeState && observationsRunning && <p className="text-[var(--text-muted)]" role="status">
          {browserGaugeState.point ? "Recent camera estimate · accuracy unknown" :
            browserGaugeState.anchorCount > 0 ? `${browserGaugeState.anchorCount}/3 camera alignment points. Move, then confirm your position again.` :
              browserGaugeState.canConfirmCurrent ? "Recent camera motion ready. Confirm where you are for alignment." :
                "Camera alignment waiting. Manual locations remain available."}
        </p>}
        {fixNotice && <p className="text-[var(--text-muted)]">{fixNotice}</p>}
        <SessionArchiveControls archive={archive} fallbackTail={saveLocalSession} />
        {snapshot.signalStatus.vio?.status !== "unsupported" && <p className="text-[var(--text-muted)]">Experimental camera motion. Images stay on this device.</p>}
        {snapshot.localPose?.timeBasis === "receipt-only" && <p className="text-[var(--text-muted)]">Source timing unavailable; receipt age only.</p>}
        {nativePoseAvailable ? <p className="text-[var(--text-muted)]">Experimental native camera motion connected.</p> : snapshot.signalStatus.vio && <p className="text-[var(--text-muted)]">{snapshot.signalStatus.vio.status === "unsupported" ? nativeHostAvailable ? "Native camera is unavailable in this build." : "Camera motion is unavailable on this browser." : snapshot.signalStatus.vio.status === "denied" ? "Camera permission was denied." : snapshot.signalStatus.vio.status === "failed" ? "Camera motion failed. Confirm your position manually." : snapshot.signalStatus.vio.status === "available" ? "Camera motion connected." : "Camera position is currently unknown."}</p>}
        {snapshot.signalStatus.vio?.status === "unsupported" && !nativeHostAvailable && <div className="space-y-1 border-t border-white/10 pt-2">
          <button type="button" disabled={observationsStarting || snapshot.mode !== "tracking"}
            className="min-h-10 w-full rounded-lg border border-white/15 px-2 disabled:opacity-50"
            onClick={() => { if (observationsRunning || motionRunning) { latestFeatures.current = null; void observations.current?.stop(); motion.current?.stop(); }
              else void startObservations(); }}>{observationsStarting ? "Starting…" : observationsRunning || motionRunning ? "Stop camera + motion check" : "Check camera + motion"}</button>
          <p className="text-[var(--text-muted)]">{snapshot.signalStatus.camera?.status === "denied" ? "Camera permission was denied." :
            snapshot.signalStatus.camera?.status === "failed" || snapshot.signalStatus.camera?.status === "unsupported" ? "Camera observations are unavailable." :
            observationsRunning && featureSummary && featureSummary.state !== "unknown" ? `${featureSummary.count} image points ${featureSummary.state === "tracked" ? "tracked" : "found"}. Position remains unavailable.` :
            browserAlignmentEnabled ? "Experimental camera alignment. Images stay local." : "Camera check does not estimate position. Images stay local."}</p>
          {snapshot.signalStatus.acceleration && <p className="text-[var(--text-muted)]">{
            snapshot.signalStatus.acceleration.status === "denied" ? "Motion permission denied." :
            snapshot.signalStatus.acceleration.status === "unsupported" ? "Motion unavailable on this browser." :
            snapshot.signalStatus.acceleration.status === "available" && snapshot.signalStatus.gyroscope?.status === "available" ? "Motion readings received." :
            "Motion readings unavailable."}</p>}
        </div>}
      </div>}
    </section>
  </>;
}
