export type EntityId = string;
export type IsoTimestamp = string;

export type SyncableEntity = {
  id: EntityId;
  ownerId: EntityId;
  walkthroughId?: EntityId;
  clientId: string;
  version: number;
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
  deletedAt: IsoTimestamp | null;
};

export type WalkthroughStatus = "draft" | "field-ready" | "capturing" | "review";

export type Walkthrough = SyncableEntity & {
  name: string;
  address: string | null;
  status: WalkthroughStatus;
};

export type Floor = SyncableEntity & {
  walkthroughId: EntityId;
  name: string;
  levelIndex: number;
  activeAssetId: EntityId | null;
};

export type FloorAssetKind = "source" | "raster" | "overhead";
export type FloorAssetFormat = "pdf" | "png" | "jpeg" | "webp" | "heic";

export type FloorAsset = SyncableEntity & {
  walkthroughId: EntityId;
  floorId: EntityId;
  kind: FloorAssetKind;
  format: FloorAssetFormat;
  storagePath: string;
  originalFilename: string;
  width: number | null;
  height: number | null;
  sourceAssetId: EntityId | null;
};

export type NodeType = SyncableEntity & {
  templateId: EntityId | null;
  walkthroughId: EntityId | null;
  name: string;
  color: string | null;
  fillColor: string | null;
  iconStoragePath: string | null;
};

export type Node = SyncableEntity & {
  walkthroughId: EntityId;
  floorId: EntityId;
  nodeTypeId: EntityId | null;
  title: string;
  pageIndex: number;
  xPct: number;
  yPct: number;
  /**
   * Suite fields (KAL-587). Optional so rows and clients from before the suite
   * work still type-check. `suiteDeviceId` is the device's shared id across
   * Walkthru, Plot and Survey: the server sets it to the node's own id the
   * first time the node has a Category, and copies keep it. Building, Wing and
   * Floor always come from the node's page; Location is set per node.
   */
  suiteDeviceId?: EntityId | null;
  building?: string | null;
  wing?: string | null;
  floorLabel?: string | null;
  location?: string | null;
};

/** Building, Wing and Floor for one page, keyed by (floorId, pageIndex). */
export type PageLocation = {
  walkthroughId: EntityId;
  floorId: EntityId;
  pageIndex: number;
  building: string | null;
  wing: string | null;
  floorLabel: string | null;
};

export type MediaKind = "photo" | "video" | "audio";

export type MediaAsset = SyncableEntity & {
  walkthroughId: EntityId;
  floorId: EntityId | null;
  nodeId: EntityId | null;
  kind: MediaKind;
  storagePath: string;
  localPath: string | null;
  capturedAtMs: number;
  audioStartMs: number | null;
  audioEndMs: number | null;
  durationMs: number | null;
};

// Phase 5 Plan 01 (AUD-01/02) — `storagePath` is nullable so a lifecycle row
// created at "Start walkthrough" can exist before any bytes are uploaded;
// `durationMs` and `endedAt` are filled in by `endWalkthroughRecordingAction`.
export type AudioRecording = SyncableEntity & {
  walkthroughId: EntityId;
  storagePath: string | null;
  localPath: string | null;
  durationMs: number | null;
  startedAt: IsoTimestamp;
  endedAt: IsoTimestamp | null;
};

// Phase 5 Plan 01 — alias used by the web layer for parity with NodeRecord /
// MediaRecord naming. Same shape as `AudioRecording`.
export type AudioRecordingRecord = AudioRecording;

// Phase 5 Plan 01 (AUD-04) — `endMs` is nullable for "open" ranges captured
// while the user is still at a pin. `durationMs` is plain bigint (was a
// generated stored column in the Phase 1 schema; the lifecycle migration
// dropped GENERATED so mobile can pre-fill it from a more accurate clock).
export type AudioRange = {
  id: EntityId;
  walkthroughId: EntityId;
  recordingId: EntityId;
  nodeId: EntityId | null;
  mediaAssetId: EntityId | null;
  startMs: number;
  endMs: number | null;
  durationMs: number | null;
};

// Phase 5 Plan 01 — alias for parity with NodeRecord / MediaRecord naming.
export type AudioRangeRecord = AudioRange;

export type NoteInputKind = "typed" | "freehand";

export type NoteBlock = SyncableEntity & {
  walkthroughId: EntityId;
  floorId: EntityId | null;
  nodeId: EntityId | null;
  inputKind: NoteInputKind;
  text: string | null;
  drawingPath: string | null;
};

export type AnnotationTool = "pen" | "highlighter" | "eraser" | "rectangle" | "cloud";

export type AnnotationPoint = {
  x: number;
  y: number;
  pressure?: number;
};

export type AnnotationStroke = SyncableEntity & {
  walkthroughId: EntityId;
  floorId: EntityId;
  nodeId: EntityId | null;
  tool: AnnotationTool;
  color: string;
  width: number;
  points: AnnotationPoint[];
};

export type SyncOperation = {
  id: EntityId;
  entity: string;
  entityId: EntityId;
  operation: "insert" | "update" | "delete" | "upload";
  payload: unknown;
  localVersion: number;
  status: "queued" | "syncing" | "synced" | "failed";
  attempts: number;
  lastError: string | null;
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
};

export type SyncConflict = {
  id: EntityId;
  entity: string;
  entityId: EntityId;
  walkthroughId: EntityId | null;
  localVersion: number;
  remoteVersion: number;
  localSnapshot: unknown;
  remoteSnapshot: unknown;
  status: "unresolved" | "resolved";
  createdAt: IsoTimestamp;
  resolvedAt: IsoTimestamp | null;
};

export type Transcript = SyncableEntity & {
  walkthroughId: EntityId;
  recordingId: EntityId;
  kind: "raw" | "cleaned";
  storagePath: string;
};

export type ActionItem = SyncableEntity & {
  walkthroughId: EntityId;
  transcriptId: EntityId | null;
  title: string;
  status: "open" | "done";
};

export type MovementPath = SyncableEntity & {
  walkthroughId: EntityId;
  floorId: EntityId;
  anchorNodeId: EntityId | null;
  pathStoragePath: string;
};

export type Template = SyncableEntity & {
  name: string;
  description: string | null;
};
