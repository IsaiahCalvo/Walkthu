import type { CategoryType } from "@/lib/category-types";
import type { RecordingLevelProfile, RecordingPauseSpan } from "@walkthrough/shared";
import type { CanonicalAnnotationStroke } from "@/lib/annotation-mutation";
import type { TextMarkup } from "@/lib/text-markup";
import type { AnnotationMeasure } from "@/lib/measure/measure-scale";
import type {
  MeetingDocumentJson,
  MeetingNoteSection,
} from "@walkthrough/shared";
import type { AiOutputFreshness } from "../ai-job-lifecycle";
import type { PageOrderReference } from "../page-order";
import type { WalkthroughLock } from "../walkthrough-lock-copy";

export type WalkthroughSummary = {
  id: string;
  name: string;
  address: string | null;
  status: string;
  updated_at: string;
  owner_id: string;
  /** False when the signed-in person may not delete it (KAL-187 rule). */
  can_delete?: boolean;
  /** False when the signed-in person may only look. Left out when it can't be told. */
  can_edit?: boolean;
  /** Home's list columns (KAL-907); each is left out when it can't be read. */
  created_at?: string;
  project?: { id: string; name: string };
  /** Every project it is in, when more than one (`project` is the first). */
  project_ids?: string[];
  /** The plan files' bytes, as Survey's Size is its PDF's. */
  size_bytes?: number;
  /** Someone else can open this one of the owner's own (Home's Shared by me). */
  shared_by_me?: boolean;
  /** This person's own labels on it (KAL-907 round 4), a to z. */
  labels?: string[];
  /** When this person last opened it (KAL-907 round 4). */
  opened_at?: string;
  /** Read-only for everyone until its owner unlocks it (KAL-1001). In Home's
   * list null says it is open; left out, the database can't lock yet. */
  lock?: WalkthroughLock | null;
  thumbnail?: {
    format: string;
    signedUrl: string | null;
    signedUrlExpiresAt?: string | null;
    originalFilename: string | null;
    width: number | null;
    height: number | null;
    rotation?: 90 | 180 | 270;
  };
  // Aggregate stats for the home Index card. Optional so existing call sites
  // (e.g. WalkthroughDetails extension) continue to compile.
  stats?: {
    floors: number;
    pages?: number;
    nodes: number;
    notes: number;
    photos: number;
    audioMs: number;
    fileFormat: string | null;
  };
};

export type WalkthroughDetails = WalkthroughSummary & {
  detailLevel?: "initial" | "full";
  /** "view" when the signed-in person reaches the walk through a Viewer invite (#645). */
  viewerAccess?: "view" | "edit";
  /** Set while the walk is in Archive. It opens again once restored (#1079). */
  archivedAt?: string;
  /** Page display order and deleted pages (lib/page-order.ts). */
  pageOrder?: PageOrderReference[];
  pageOrderRevision?: number;
  /** Building, Wing and Floor per page (KAL-587); only with the `suite` flag. */
  pageLocations?: PageLocationRecord[];
  /** Lightweight server audit used by destructive decisions before secondary content hydrates. */
  nodeContentAudit?: Record<string, NodeContentAudit>;
  /** False when either server query needed to prove content absence failed. */
  nodeContentAuditComplete?: boolean;
  floors: FloorRecord[];
  shares: ShareRecord[];
  nodes: NodeRecord[];
  nodeTypes: NodeTypeRecord[];
  templates: TemplateRecord[];
  mediaAssets: MediaRecord[];
  notes: NoteRecord[];
  audioRecordings: AudioRecordingRecord[];
  transcripts: TranscriptRecord[];
  transcriptCues: TranscriptCueRecord[];
  transcriptInsights: TranscriptInsightRecord[];
  actionItems: ActionItemRecord[];
  // Phase 3 additions — per-node and per-walkthrough derived views.
  nodeMedia: Record<string, MediaRecord[]>; // nodeId → photo+video assets (oldest first)
  nodeAudio: Record<string, MediaRecord[]>; // nodeId → audio assets (oldest first)
  globalMedia: MediaRecord[];
  nodeNotes: Record<string, NoteRecord>; // nodeId → single TipTap-JSON notes row per pin
  walkthroughNotes: NoteRecord | null; // walkthrough-wide notes (nodeId=null, floorId=null)
  // Phase 5 Plan 01 (AUD-01/02) — server-rendered initial state for the
  // Start/Stop Walkthrough toggle. `null` means no active recording; the
  // top bar renders "Start Walkthrough". Otherwise it renders "Stop
  // Walkthrough" with the recording id pre-bound.
  activeRecording: AudioRecordingRecord | null;
  latestCompletedRecording: AudioRecordingRecord | null;
  hasCleanedTranscript: boolean;
  // Phase 5 Plan 02 (AUD-04 + playback) — `audio_ranges` rows for the latest
  // completed recording (or active recording if no completed one). Drives the
  // PlaybackTimeline highlight integration and the per-node range chips in
  // popup/sidebar Audio tabs. Empty list when no recording exists.
  audioRanges: AudioRangeRecord[];
  // VIEW-08 — floor-plan canvas annotations (pen + highlighter strokes),
  // grouped by `${floorId}:${pageIndex}` so StrokeLayer can splat them per-page.
  annotationsByPage: Record<string, AnnotationRecord[]>;
  importedPdfAnnotationEditsByAssetPage?: Record<
    string,
    ImportedPdfAnnotationEditRecord[]
  >;
};

/** What an open walk still lacks after its "initial" load (getWalkthroughRest). */
export type WalkthroughRest = Pick<
  WalkthroughDetails,
  | "id"
  | "shares"
  | "mediaAssets"
  | "notes"
  | "transcripts"
  | "nodeMedia"
  | "nodeAudio"
  | "globalMedia"
  | "nodeNotes"
  | "walkthroughNotes"
  | "hasCleanedTranscript"
  | "audioRanges"
> &
  Required<Pick<WalkthroughDetails, "nodeContentAudit" | "nodeContentAuditComplete">> & {
    detailLevel: "rest";
  };

export type NodeContentAudit = {
  mediaCount: number;
  audioCount: number;
  hasNotes: boolean;
};

// VIEW-08 — pen / highlighter stroke captured on the floor-plan canvas.
// `geometry` is canonical for disconnected centerlines or filled outlines
// with holes. Legacy rows may only carry `points`.
export type AnnotationStrokeShape = {
  points: Array<{ xPct: number; yPct: number }>;
  geometry?:
    | {
        type: "centerline";
        segments: Array<Array<{ xPct: number; yPct: number }>>;
      }
    | {
        type: "outline";
        polygons: Array<Array<Array<{ xPct: number; yPct: number }>>>;
      };
  color: string;
  opacity: number;
  widthPx: number;
  penType?: CanonicalAnnotationStroke["penType"];
  penWidths?: CanonicalAnnotationStroke["penWidths"];
  lineStyle?: CanonicalAnnotationStroke["lineStyle"];
  text?: CanonicalAnnotationStroke["text"];
  shape?: CanonicalAnnotationStroke["shape"];
  measure?: AnnotationMeasure;
  pageScale?: CanonicalAnnotationStroke["pageScale"];
  textMarkup?: TextMarkup;
  stackOrder?: number;
  /** Rotation of the selection frame; the saved points are already turned. */
  rotationDeg?: number;
  locked?: boolean;
  groupId?: string;
  /** Layers (Nightly): none means the default layer. */
  layerId?: string;
  /** Images on a page (Nightly): the picture inside a rect mark. */
  image?: CanonicalAnnotationStroke["image"];
  link?: CanonicalAnnotationStroke["link"];
  audio?: CanonicalAnnotationStroke["audio"];
  counter?: CanonicalAnnotationStroke["counter"];
  subject?: string;
  note?: string;
};
/** The author of a mark drawn in this visit, or in a walk kept on this device: the person here. */
export const OWN_AUTHOR = "me";
export type AnnotationRecord = {
  id: string;
  walkthrough_id: string;
  floor_id: string | null;
  pageIndex: number;
  kind: "pen" | "highlighter";
  stroke: AnnotationStrokeShape;
  revision?: number;
  updated_at: string;
  /** Who drew it (an account id, or OWN_AUTHOR) and when, for the Properties panel. */
  authorId?: string;
  createdAt?: string;
};

export type ImportedPdfAnnotationEditRecord = {
  copySourceId?: string;
  copyOrigin?: import("@/lib/imported-copy-origin").ImportedCopyOrigin;
  style?: import("@/lib/imported-pdf-annotation-edit-contract").ImportedPdfAnnotationStyle;
  walkthroughId: string;
  floorId: string;
  assetId: string;
  sourceAssetId: string;
  pageIndex: number;
  sourceId: string;
  box: {
    leftPct: number;
    topPct: number;
    widthPct: number;
    heightPct: number;
  };
  rotationDeg: number;
  hidden: boolean;
  revision: number;
  updatedAt: string;
};

export type FloorRecord = {
  id: string;
  name: string;
  level_index: number;
  active_asset_id: string | null;
  floor_assets: FloorAssetRecord[];
};

export type FloorAssetRecord = {
  id: string;
  kind: string;
  format: string;
  storage_path: string;
  original_filename: string;
  width: number | null;
  height: number | null;
  deleted_at?: string | null;
  source_asset_id?: string | null;
  signedUrl?: string | null;
  signedUrlExpiresAt?: string | null;
  preview?: {
    assetId: string;
    url: string;
    width: number;
    height: number;
  } | null;
};

export type ShareRecord = {
  id: string;
  invitee_email: string;
  role: string;
  revoked_at: string | null;
};

export type NodeRecord = {
  id: string;
  floor_id: string;
  nodeTypeId?: string | null;
  title: string;
  pageIndex: number;
  xPct: number;
  yPct: number;
  updated_at: string;
  created_during_recording_id?: string | null;
  createdDuringRecordingStartedAt?: string | null;
  /** How far into that recording it was dropped; null when it can't be known. */
  droppedAtMs?: number | null;
  /** Suite fields (KAL-587); present only when the `suite` flag is on. */
  suiteDeviceId?: string | null;
  building?: string | null;
  wing?: string | null;
  floorLabel?: string | null;
  location?: string | null;
};

/** Building, Wing and Floor for one page, keyed by (floorId, pageIndex). */
export type PageLocationRecord = {
  floorId: string;
  pageIndex: number;
  building: string | null;
  wing: string | null;
  floorLabel: string | null;
};

export type NodeTypeRecord = {
  id: string;
  template_id: string | null;
  walkthrough_id: string | null;
  name: string;
  color: string | null;
  fill_color: string | null;
  text_color: string | null;
  glyph: string | null;
  icon_storage_path: string | null;
  icon_mode: "inset" | "fullbleed" | null;
  icon_offset_x: number | null;
  icon_offset_y: number | null;
  icon_scale: number | null;
  sort_order?: number;
  /** Its Types (PTZ under Camera). Absent while the database can't hold them. */
  category_types?: CategoryType[];
  iconSignedUrl?: string | null;
  iconSignedUrlExpiresAt?: string | null;
};

export type TemplateRecord = {
  id: string;
  name: string;
  description: string | null;
  /** Who made it; the Free plan's template limit counts only one's own (#609). */
  owner_id?: string | null;
  nodeTypes: NodeTypeRecord[];
};

export type MediaRecord = {
  id: string;
  kind: "photo" | "video" | "audio"; // Plan 01 extended MediaKind
  node_id: string | null;
  captured_at_ms: number;
  storage_path: string;
  created_during_recording_id?: string | null;
  createdDuringRecordingStartedAt?: string | null;
  signedUrl?: string | null;
  signedUrlExpiresAt?: string | null;
  updated_at?: string;
};

export type NoteRecord = {
  id: string;
  node_id: string | null;
  floor_id: string | null;
  walkthrough_id: string;
  input_kind: string;
  text: string | null;
  version?: number;
  updated_at: string;
  created_during_recording_id?: string | null;
  createdDuringRecordingStartedAt?: string | null;
};

// Phase 5 Plan 01 (AUD-01/02) — `storage_path` is nullable: a lifecycle row
// created at "Start walkthrough" exists before any bytes are uploaded.
export type AudioRecordingRecord = {
  id: string;
  duration_ms: number | null;
  storage_path: string | null;
  started_at: string;
  ended_at: string | null;
  paused_at: string | null;
  paused_duration_ms: number;
  // Several devices on one walk (flag multi-device-recording). Set
  // only when the database has the device columns; absent otherwise.
  device_id?: string | null;
  device_label?: string | null;
  pause_spans?: RecordingPauseSpan[];
  level_profile?: RecordingLevelProfile | null;
};

// Phase 5 Plan 02 — per-node range stamp inside a master recording (AUD-04).
// `end_ms` is nullable for the "open range" state (range started but not
// ended yet). `node_id` is nullable in the schema but for playback purposes
// we only fetch / use rows with a non-null node_id (a range linked to a pin).
export type AudioRangeRecord = {
  id: string;
  recording_id: string;
  node_id: string;
  start_ms: number;
  end_ms: number | null;
  duration_ms: number | null;
};

export type TranscriptRecord = {
  id: string;
  recording_id: string | null;
  kind: "raw" | "cleaned";
  storage_path: string;
  text?: string | null;
  created_at: string;
  ai?: AiGeneratedOutputMetadata;
};

export type TranscriptInsightRecord = {
  id: string;
  recording_id: string | null;
  transcript_id: string | null;
  provider: "offline" | "cloud" | "fallback";
  model: string | null;
  summary: string;
  talking_points: string[];
  sections: MeetingNoteSection[];
  next_steps: string[];
  document_json: MeetingDocumentJson;
  created_at: string;
  updated_at?: string;
  ai?: AiGeneratedOutputMetadata & {
    sourceTranscriptId: string | null;
    sourceTranscriptRevision: number | null;
  };
};

export type AiGeneratedOutputMetadata = {
  generationJobId: string | null;
  provider: string | null;
  model: string | null;
  providerProfile: string | null;
  source: {
    table: string | null;
    id: string | null;
    hash: string | null;
    revision: string | null;
    updatedAt: string | null;
  };
  revision: number | null;
  isCurrent: boolean;
  staleAt: string | null;
  supersededAt: string | null;
  editedAt: string | null;
  editSource: "user" | "ai_generated" | "system" | null;
  freshness: AiOutputFreshness;
};

export type TranscriptCueRecord = {
  id: string;
  recording_id: string | null;
  transcript_id: string;
  cue_index: number;
  start_ms: number;
  end_ms: number;
  text: string;
  speaker?: string | null;
};

export type ActionItemRecord = {
  id: string;
  transcript_id: string | null;
  title: string;
  status: "open" | "done";
  created_at: string;
};
