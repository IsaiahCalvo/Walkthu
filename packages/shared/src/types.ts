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
  walkthroughId: EntityId | null;
  name: string;
  color: string | null;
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

export type AudioRecording = SyncableEntity & {
  walkthroughId: EntityId;
  storagePath: string;
  localPath: string | null;
  durationMs: number | null;
  startedAt: IsoTimestamp;
  endedAt: IsoTimestamp | null;
};

export type AudioRange = {
  id: EntityId;
  walkthroughId: EntityId;
  recordingId: EntityId;
  nodeId: EntityId | null;
  mediaAssetId: EntityId | null;
  startMs: number;
  endMs: number;
  durationMs: number;
};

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
