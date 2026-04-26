// packages/shared/src/outbox.ts
// Typed offline outbox — discriminated union on (entity × op) per D-05.
// Phase 1 ships TYPES + UNIT TESTS ONLY (D-07). Mobile's live sync path
// continues to use the untyped SyncOperation in types.ts; Phase 5 swaps it.
//
// Per D-06: 8 entities × 4 ops = 32 variants.
//   Entities: Walkthrough, Floor, FloorAsset, Node, NoteBlock, MediaAsset, AudioRecording, AudioRange
//   Ops:      insert | update | delete | upload
// Per D-08: every variant carries a top-level `version: number` (NOT inside payload).
//
// Entity discriminator literals (Phase 5 must use these strings verbatim when
// reading/writing the live sync path):
//   walkthrough | floor | floorAsset | nodes (plural — matches the existing
//   apps/mobile/src/storage/localDatabase.ts outbox table convention)
//   noteBlock | mediaAsset | audioRecording | audioRange

import type {
  EntityId,
  Walkthrough,
  Floor,
  FloorAsset,
  Node,
  NoteBlock,
  MediaAsset,
  AudioRecording,
  AudioRange,
} from "./types";

export type OutboxOperation = "insert" | "update" | "delete" | "upload";

export type DeletePayload = { id: EntityId };
export type UploadPayload = { id: EntityId; localPath: string; storagePath: string };

export namespace WalkthroughOutbox {
  export type Insert = { entity: "walkthrough"; op: "insert"; payload: Walkthrough; version: number };
  export type Update = { entity: "walkthrough"; op: "update"; payload: Walkthrough; version: number };
  export type Delete = { entity: "walkthrough"; op: "delete"; payload: DeletePayload; version: number };
  export type Upload = { entity: "walkthrough"; op: "upload"; payload: UploadPayload; version: number };
  export type Any = Insert | Update | Delete | Upload;
}

export namespace FloorOutbox {
  export type Insert = { entity: "floor"; op: "insert"; payload: Floor; version: number };
  export type Update = { entity: "floor"; op: "update"; payload: Floor; version: number };
  export type Delete = { entity: "floor"; op: "delete"; payload: DeletePayload; version: number };
  export type Upload = { entity: "floor"; op: "upload"; payload: UploadPayload; version: number };
  export type Any = Insert | Update | Delete | Upload;
}

export namespace FloorAssetOutbox {
  export type Insert = { entity: "floorAsset"; op: "insert"; payload: FloorAsset; version: number };
  export type Update = { entity: "floorAsset"; op: "update"; payload: FloorAsset; version: number };
  export type Delete = { entity: "floorAsset"; op: "delete"; payload: DeletePayload; version: number };
  export type Upload = { entity: "floorAsset"; op: "upload"; payload: UploadPayload; version: number };
  export type Any = Insert | Update | Delete | Upload;
}

export namespace NodeOutbox {
  export type Insert = { entity: "nodes"; op: "insert"; payload: Node; version: number };
  export type Update = { entity: "nodes"; op: "update"; payload: Node; version: number };
  export type Delete = { entity: "nodes"; op: "delete"; payload: DeletePayload; version: number };
  export type Upload = { entity: "nodes"; op: "upload"; payload: UploadPayload; version: number };
  export type Any = Insert | Update | Delete | Upload;
}

export namespace NoteBlockOutbox {
  export type Insert = { entity: "noteBlock"; op: "insert"; payload: NoteBlock; version: number };
  export type Update = { entity: "noteBlock"; op: "update"; payload: NoteBlock; version: number };
  export type Delete = { entity: "noteBlock"; op: "delete"; payload: DeletePayload; version: number };
  export type Upload = { entity: "noteBlock"; op: "upload"; payload: UploadPayload; version: number };
  export type Any = Insert | Update | Delete | Upload;
}

export namespace MediaAssetOutbox {
  export type Insert = { entity: "mediaAsset"; op: "insert"; payload: MediaAsset; version: number };
  export type Update = { entity: "mediaAsset"; op: "update"; payload: MediaAsset; version: number };
  export type Delete = { entity: "mediaAsset"; op: "delete"; payload: DeletePayload; version: number };
  export type Upload = { entity: "mediaAsset"; op: "upload"; payload: UploadPayload; version: number };
  export type Any = Insert | Update | Delete | Upload;
}

export namespace AudioRecordingOutbox {
  export type Insert = { entity: "audioRecording"; op: "insert"; payload: AudioRecording; version: number };
  export type Update = { entity: "audioRecording"; op: "update"; payload: AudioRecording; version: number };
  export type Delete = { entity: "audioRecording"; op: "delete"; payload: DeletePayload; version: number };
  export type Upload = { entity: "audioRecording"; op: "upload"; payload: UploadPayload; version: number };
  export type Any = Insert | Update | Delete | Upload;
}

export namespace AudioRangeOutbox {
  export type Insert = { entity: "audioRange"; op: "insert"; payload: AudioRange; version: number };
  export type Update = { entity: "audioRange"; op: "update"; payload: AudioRange; version: number };
  export type Delete = { entity: "audioRange"; op: "delete"; payload: DeletePayload; version: number };
  export type Upload = { entity: "audioRange"; op: "upload"; payload: UploadPayload; version: number };
  export type Any = Insert | Update | Delete | Upload;
}

export type OutboxEntry =
  | WalkthroughOutbox.Any
  | FloorOutbox.Any
  | FloorAssetOutbox.Any
  | NodeOutbox.Any
  | NoteBlockOutbox.Any
  | MediaAssetOutbox.Any
  | AudioRecordingOutbox.Any
  | AudioRangeOutbox.Any;
