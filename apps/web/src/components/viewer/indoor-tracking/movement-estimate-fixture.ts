import { IndoorTrackingEngine, IndoorTranslationDirection, type IndoorPose, type IndoorTrackingEvent, type TranslationDirection } from "@walkthrough/shared";

/** Authored positions/geometry, using the real registration and direction helpers. */
export function movementEstimateFixture(hand: IndoorPose["horizontalHandedness"] = "right-handed-up", a = 40, b = 30) {
  const engine = new IndoorTrackingEngine("movement-fixture", { allowConditionalProviders: true });
  const helper = new IndoorTranslationDirection();
  let direction: TranslationDirection | null = null, sequence = 0;
  const envelope = (at: number) => ({ eventId: `movement:${++sequence}`, receivedSessionMs: at,
    clock: { id: "fixture-source", epoch: "one", value: at, unit: "ms" as const,
      semantics: "acquisition" as const, mappedSessionMs: at, mappingErrorMs: 0 } });
  const send = (event: IndoorTrackingEvent) => { engine.accept(event); direction = helper.observe(event, event.receivedSessionMs); };
  const pose = (at: number, xM: number, yM: number, patch: Partial<IndoorPose> = {}) => send({ ...envelope(at), kind: "provider-pose",
    pose: { providerId: "fixture", frameId: "local", frameEpoch: "one", horizontalHandedness: hand,
      xM, yM, upM: 0, tracking: "tracking", qualification: "conditional", qualificationEvidenceId: null,
      reportedErrorM: null, nativeBuildId: null, providerVersion: "fixture-only", correlationGroups: [], ...patch } });
  const fix = (at: number, x: number, y: number) => send({ ...envelope(at), kind: "confirm-location", physicalFloorId: "known-level",
    page: { documentId: "upload", assetId: "asset", pageIndex: 2, xPct: x/800, yPct: y/400, width: 800, height: 400 } });
  pose(0, 0, 0); fix(0, 200, 200); pose(100, 1, 0); fix(100, 200+a, 200+b);
  pose(200, 2, 0); pose(300, 2, 1);
  return { engine, helper, pose, fix, send, envelope, direction: () => direction!, snapshot: (at = 300) => engine.snapshot(at) };
}
