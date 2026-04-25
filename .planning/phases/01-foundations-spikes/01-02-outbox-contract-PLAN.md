---
phase: 01-foundations-spikes
plan: 02
type: execute
wave: 2
depends_on: ["01-01-coords-contract"]
files_modified:
  - packages/shared/src/outbox.ts
  - packages/shared/src/outbox.test.ts
  - packages/shared/src/index.ts
autonomous: true
requirements: [FND-02]
must_haves:
  truths:
    - "Every offline mutation in the milestone scope has a typed OutboxEntry variant covering (entity × operation)."
    - "Every variant carries a top-level version: number (NOT inside payload) per D-08."
    - "Removing a case from a consumer switch fails TypeScript compile via assertNever."
    - "All 32 variants survive JSON.parse(JSON.stringify(entry)) unchanged."
  artifacts:
    - path: "packages/shared/src/outbox.ts"
      provides: "Discriminated-union OutboxEntry covering 8 entities × 4 ops = 32 variants, with top-level version field"
      exports: ["OutboxEntry", "OutboxOperation", "WalkthroughOutbox", "FloorOutbox", "FloorAssetOutbox", "NodeOutbox", "NoteBlockOutbox", "MediaAssetOutbox", "AudioRecordingOutbox", "AudioRangeOutbox"]
      min_lines: 60
    - path: "packages/shared/src/outbox.test.ts"
      provides: "32-row fixture + assertNever exhaustive switch + JSON round-trip + version preservation tests"
      contains: "function assertNever(x: never): never"
      min_lines: 80
    - path: "packages/shared/src/index.ts"
      provides: "Barrel re-export of outbox"
      contains: "export * from \"./outbox\""
  key_links:
    - from: "packages/shared/src/outbox.ts"
      to: "packages/shared/src/types.ts"
      via: "import type { Walkthrough, Floor, FloorAsset, Node, NoteBlock, MediaAsset, AudioRecording, AudioRange, EntityId }"
      pattern: "import type \\{[^}]+\\} from \"./types\""
    - from: "packages/shared/src/outbox.test.ts"
      to: "packages/shared/src/outbox.ts"
      via: "import type { OutboxEntry }"
      pattern: "from \"./outbox\""
---

<objective>
Lock the typed outbox contract: a discriminated-union `OutboxEntry` in `packages/shared/src/outbox.ts` covering all 8 milestone entities × 4 operations = 32 variants, with a top-level `version: number` field on every variant. Phase 1 ships **types + unit tests only** — D-07 explicitly defers wiring to mobile's live sync path until Phase 5. Tests prove (a) all 32 variants exist as a fixture, (b) a consumer switch with `assertNever` in default fails compile if any case is removed, and (c) every variant JSON-round-trips unchanged.

Purpose: FND-02. Phase 5's version-aware sync engine reads `entry.version` directly without unwrapping payload — the type design encodes this so Phase 5 doesn't have to invent the shape.

Output:
- `packages/shared/src/outbox.ts` (32-variant discriminated union)
- `packages/shared/src/outbox.test.ts` (Vitest)
- Modified `packages/shared/src/index.ts` (re-export)
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/PROJECT.md
@.planning/ROADMAP.md
@.planning/STATE.md
@.planning/phases/01-foundations-spikes/01-CONTEXT.md
@.planning/phases/01-foundations-spikes/01-RESEARCH.md
@.planning/phases/01-foundations-spikes/01-PATTERNS.md
@.planning/phases/01-foundations-spikes/01-01-SUMMARY.md
@.planning/codebase/CONVENTIONS.md
@packages/shared/src/sync.ts
@packages/shared/src/sync.test.ts
@packages/shared/src/types.ts
@packages/shared/src/index.ts

<interfaces>
<!-- Types and existing patterns the executor reuses. Sourced from existing shared package. -->

From packages/shared/src/sync.ts (analog discriminated-union shape — lines 19-37):
```typescript
export type SyncResolution =
  | { kind: "apply-remote"; entity: string; entityId: EntityId; nextVersion: number; snapshot: EntitySnapshot }
  | { kind: "keep-local"; entity: string; entityId: EntityId; nextVersion: number; snapshot: EntitySnapshot }
  | { kind: "conflict"; conflict: SyncConflict };
```

From packages/shared/src/types.ts (entities Plan 02 imports as payload types — Node uses POST-D-02 shape from Plan 01):
```typescript
export type EntityId = string;
export type Walkthrough = SyncableEntity & { name: string; address: string | null; status: WalkthroughStatus };
export type Floor = SyncableEntity & { walkthroughId: EntityId; name: string; levelIndex: number; activeAssetId: EntityId | null };
export type FloorAsset = SyncableEntity & { walkthroughId; floorId; kind; format; storagePath; originalFilename; width; height; sourceAssetId };
export type Node = SyncableEntity & { walkthroughId; floorId; nodeTypeId; title; pageIndex: number; xPct: number; yPct: number };
export type NoteBlock = SyncableEntity & { walkthroughId; floorId; nodeId; inputKind; text; drawingPath };
export type MediaAsset = SyncableEntity & { walkthroughId; floorId; nodeId; kind; storagePath; localPath; capturedAtMs; audioStartMs; audioEndMs; durationMs };
export type AudioRecording = SyncableEntity & { walkthroughId; storagePath; localPath; durationMs; startedAt; endedAt };
export type AudioRange = { id; walkthroughId; recordingId; nodeId; mediaAssetId; startMs; endMs; durationMs };
```

(Note: AudioRange does NOT extend SyncableEntity in current types.ts. The outbox payload still uses it as-is — the sync engine treats AudioRange as a child of AudioRecording and version-controls it via the parent. That nuance is Phase 5's problem; Phase 1 just types the variant.)

From packages/shared/src/index.ts (current barrel — Plan 01 added "./coords"; Plan 02 appends "./outbox"):
```typescript
export * from "./audio";
export * from "./notes";
export * from "./naming";
export * from "./storage";
export * from "./sync";
export * from "./types";
export * from "./coords";   // added by Plan 01
// add: export * from "./outbox";
```
</interfaces>
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1: Implement outbox.ts (32-variant discriminated union, namespace-per-entity)</name>
  <files>packages/shared/src/outbox.ts</files>
  <read_first>
    - packages/shared/src/sync.ts (analog discriminated-union pattern — lines 19-37)
    - packages/shared/src/types.ts (entity types this file imports — confirm Node has pageIndex/xPct/yPct after Plan 01)
    - .planning/phases/01-foundations-spikes/01-RESEARCH.md §"Typed outbox design" (lines ~372-595 — Option 3 namespace-per-entity, top-level version, fingerprint reuse)
    - .planning/phases/01-foundations-spikes/01-PATTERNS.md §"packages/shared/src/outbox.ts" (lines ~142-211 — analog mapping, discriminated-union pattern, version placement)
    - .planning/phases/01-foundations-spikes/01-CONTEXT.md D-05/D-06/D-08 (D-05: discriminated union, no `payload: unknown`; D-06: 8 entities × 4 ops; D-08: top-level version field)
    - .planning/codebase/CONVENTIONS.md (named exports, no defaults, no React/Next/Expo/RN imports in shared package)
  </read_first>
  <behavior>
    - OutboxEntry type narrows correctly when discriminating on `entity` alone (`switch (e.entity) { case 'walkthrough': ... }`)
    - OutboxEntry type narrows correctly when discriminating on `op` alone (an `Extract<OutboxEntry, { op: 'upload' }>` filter typechecks)
    - Every variant has a top-level `version: number` field at the variant root (NOT inside payload)
    - Removing one of the 8 entity arms from a switch statement causes a TypeScript compile error via `assertNever`
    - Removing one of the 4 ops from an entity's namespace's `Any` union causes a TypeScript compile error via `assertNever` on a switch over `op`
    - All 32 variants are valid JSON (no Date, no Map, no Function in shapes)
    - Insert and Update variants share the entity payload type; Delete uses `{ id: EntityId }`; Upload uses `{ id: EntityId; localPath: string; storagePath: string }`
  </behavior>
  <action>
Create `packages/shared/src/outbox.ts` using the **namespace-per-entity** structure (RESEARCH.md §"Typed outbox design" Option 3 — recommended). Module is type-only at runtime; only `import type { ... } from "./types"` allowed.

```typescript
// packages/shared/src/outbox.ts
// Typed offline outbox — discriminated union on (entity × op) per D-05.
// Phase 1 ships TYPES + UNIT TESTS ONLY (D-07). Mobile's live sync path
// continues to use the untyped SyncOperation in types.ts; Phase 5 swaps it.
//
// Per D-06: 8 entities × 4 ops = 32 variants.
//   Entities: Walkthrough, Floor, FloorAsset, Node, NoteBlock, MediaAsset, AudioRecording, AudioRange
//   Ops:      insert | update | delete | upload
// Per D-08: every variant carries a top-level `version: number` (NOT inside payload).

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

// --- Common payload shapes ---

export type OutboxOperation = "insert" | "update" | "delete" | "upload";

export type DeletePayload = { id: EntityId };
export type UploadPayload = { id: EntityId; localPath: string; storagePath: string };

// --- Per-entity variants (8 namespaces × 4 ops = 32 variants) ---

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

// --- The flat union the rest of the app consumes ---

export type OutboxEntry =
  | WalkthroughOutbox.Any
  | FloorOutbox.Any
  | FloorAssetOutbox.Any
  | NodeOutbox.Any
  | NoteBlockOutbox.Any
  | MediaAssetOutbox.Any
  | AudioRecordingOutbox.Any
  | AudioRangeOutbox.Any;
```

Notes:
- Entity discriminator literals: `walkthrough`, `floor`, `floorAsset`, `nodes` (plural — matches the existing `apps/mobile/src/storage/localDatabase.ts` outbox table convention where the entity column stores `'nodes'` for the Node CRUD), `noteBlock`, `mediaAsset`, `audioRecording`, `audioRange`. Document these literals in a comment so Phase 5 picks them up correctly.
- The `Insert` and `Update` variants share the same payload type (the full entity). Phase 5 may want to differentiate later (e.g., partial updates) — that's out of scope for Phase 1.
- The file has ZERO runtime imports — only `import type { ... } from "./types"`. Verify with grep.
- AudioRange does not extend SyncableEntity in the current types.ts. The outbox variant still uses it as-is; Phase 5 will figure out the version-via-parent semantics.
  </action>
  <verify>
    <automated>cd packages/shared && npx tsc -p tsconfig.json --noEmit 2>&1 | tee /tmp/outbox-tsc.log; test ! -s /tmp/outbox-tsc.log || (cat /tmp/outbox-tsc.log && exit 1)</automated>
  </verify>
  <acceptance_criteria>
    - File `packages/shared/src/outbox.ts` exists.
    - File contains `export type OutboxEntry =` (verbatim).
    - File contains all 8 namespace declarations: `export namespace WalkthroughOutbox`, `FloorOutbox`, `FloorAssetOutbox`, `NodeOutbox`, `NoteBlockOutbox`, `MediaAssetOutbox`, `AudioRecordingOutbox`, `AudioRangeOutbox`.
    - File contains exactly the 4 op literals (count via grep): `op: "insert"` appears 8 times, `op: "update"` appears 8 times, `op: "delete"` appears 8 times, `op: "upload"` appears 8 times. Total of 32 op declarations.
    - File contains exactly 32 occurrences of `version: number` inside variant declarations (one per variant).
    - File's only `import` line is `import type { ... } from "./types"` (verified by `grep -E '^import' packages/shared/src/outbox.ts` showing only the type-import line).
    - `cd packages/shared && npx tsc -p tsconfig.json --noEmit` exits 0.
  </acceptance_criteria>
  <done>
    outbox.ts exists with 8 namespaces × 4 ops = 32 variants, each with top-level version, namespace-grouped + flat OutboxEntry union, type-only import from "./types", TypeScript compiles clean.
  </done>
</task>

<task type="auto" tdd="true">
  <name>Task 2: Write outbox.test.ts (32-row fixture + assertNever exhaustive switch + JSON round-trip)</name>
  <files>packages/shared/src/outbox.test.ts</files>
  <read_first>
    - packages/shared/src/outbox.ts (the module just created — confirm namespace + variant names before writing fixture)
    - packages/shared/src/sync.test.ts (analog Vitest test with discriminated-union narrowing)
    - packages/shared/src/types.ts (entity types — for fixture construction)
    - .planning/phases/01-foundations-spikes/01-RESEARCH.md §"Exhaustive-switch test pattern" (lines ~498-570 — full skeleton with assertNever, ALL_ENTRIES fixture, three suite blocks)
    - .planning/phases/01-foundations-spikes/01-CONTEXT.md acceptance criterion "TypeScript compiles, exhaustive-switch tests catch a missing case, and serialized payloads round-trip through JSON.parse(JSON.stringify(entry)) unchanged"
  </read_first>
  <behavior>
    - ALL_ENTRIES fixture has exactly 32 entries (one per (entity, op) combination)
    - describeEntry(entry) returns a string matching /^[a-zA-Z]+\/(insert|update|delete|upload)$/ for all 32 entries
    - JSON.parse(JSON.stringify(entry)) deep-equals entry for all 32 entries
    - Top-level entry.version is preserved through serialization for all 32 entries (typeof === 'number')
    - Outbox version can differ from payload.version (e.g. payload.version=7, entry.version=5) without TypeScript error
    - assertNever() throws Error if called with a runtime value (negative test confirming the helper itself works)
  </behavior>
  <action>
Create `packages/shared/src/outbox.test.ts`. Use Vitest. The fixture must have exactly 32 entries — one per (entity, op) combination — to prove runtime exhaustiveness.

```typescript
import { describe, expect, it } from "vitest";
import type { OutboxEntry } from "./outbox";
import type {
  Walkthrough,
  Floor,
  FloorAsset,
  Node,
  NoteBlock,
  MediaAsset,
  AudioRecording,
  AudioRange,
  IsoTimestamp,
} from "./types";

// --- Compile-time exhaustiveness helper ---
function assertNever(x: never): never {
  throw new Error(`Unreachable outbox variant: ${JSON.stringify(x)}`);
}

// --- Fixture factories: minimal-valid SyncableEntity-extended shapes ---

const ts: IsoTimestamp = "2026-04-25T00:00:00.000Z";

const baseSyncable = {
  ownerId: "owner-1",
  walkthroughId: "wt-1",
  clientId: "client-1",
  version: 1,
  createdAt: ts,
  updatedAt: ts,
  deletedAt: null,
};

function makeWalkthrough(): Walkthrough {
  return { ...baseSyncable, id: "wt-1", name: "Test", address: null, status: "draft" };
}
function makeFloor(): Floor {
  return { ...baseSyncable, id: "fl-1", name: "Floor 1", levelIndex: 0, activeAssetId: null };
}
function makeFloorAsset(): FloorAsset {
  return {
    ...baseSyncable, id: "fa-1", floorId: "fl-1", kind: "source", format: "pdf",
    storagePath: "wt-1/floor-1.pdf", originalFilename: "floor-1.pdf",
    width: null, height: null, sourceAssetId: null,
  };
}
function makeNode(): Node {
  return {
    ...baseSyncable, id: "n-1", floorId: "fl-1", nodeTypeId: null,
    title: "Pin 1", pageIndex: 0, xPct: 0.5, yPct: 0.5,
  };
}
function makeNoteBlock(): NoteBlock {
  return {
    ...baseSyncable, id: "nb-1", floorId: null, nodeId: null,
    inputKind: "typed", text: "hello", drawingPath: null,
  };
}
function makeMediaAsset(): MediaAsset {
  return {
    ...baseSyncable, id: "m-1", floorId: null, nodeId: null,
    kind: "photo", storagePath: "wt-1/m-1.jpg", localPath: null,
    capturedAtMs: 0, audioStartMs: null, audioEndMs: null, durationMs: null,
  };
}
function makeAudioRecording(): AudioRecording {
  return {
    ...baseSyncable, id: "ar-1", storagePath: "wt-1/audio.m4a",
    localPath: null, durationMs: null, startedAt: ts, endedAt: null,
  };
}
function makeAudioRange(): AudioRange {
  return {
    id: "arn-1", walkthroughId: "wt-1", recordingId: "ar-1",
    nodeId: null, mediaAssetId: null, startMs: 0, endMs: 1000, durationMs: 1000,
  };
}

const uploadPayload = { id: "x-1", localPath: "/tmp/x", storagePath: "x.bin" };

// --- All 32 (entity × op) variants — order: 8 entities, 4 ops each ---

const ALL_ENTRIES: OutboxEntry[] = [
  // Walkthrough
  { entity: "walkthrough", op: "insert", payload: makeWalkthrough(), version: 1 },
  { entity: "walkthrough", op: "update", payload: makeWalkthrough(), version: 1 },
  { entity: "walkthrough", op: "delete", payload: { id: "wt-1" }, version: 1 },
  { entity: "walkthrough", op: "upload", payload: uploadPayload, version: 1 },
  // Floor
  { entity: "floor", op: "insert", payload: makeFloor(), version: 1 },
  { entity: "floor", op: "update", payload: makeFloor(), version: 1 },
  { entity: "floor", op: "delete", payload: { id: "fl-1" }, version: 1 },
  { entity: "floor", op: "upload", payload: uploadPayload, version: 1 },
  // FloorAsset
  { entity: "floorAsset", op: "insert", payload: makeFloorAsset(), version: 1 },
  { entity: "floorAsset", op: "update", payload: makeFloorAsset(), version: 1 },
  { entity: "floorAsset", op: "delete", payload: { id: "fa-1" }, version: 1 },
  { entity: "floorAsset", op: "upload", payload: uploadPayload, version: 1 },
  // Node
  { entity: "nodes", op: "insert", payload: makeNode(), version: 1 },
  { entity: "nodes", op: "update", payload: makeNode(), version: 1 },
  { entity: "nodes", op: "delete", payload: { id: "n-1" }, version: 1 },
  { entity: "nodes", op: "upload", payload: uploadPayload, version: 1 },
  // NoteBlock
  { entity: "noteBlock", op: "insert", payload: makeNoteBlock(), version: 1 },
  { entity: "noteBlock", op: "update", payload: makeNoteBlock(), version: 1 },
  { entity: "noteBlock", op: "delete", payload: { id: "nb-1" }, version: 1 },
  { entity: "noteBlock", op: "upload", payload: uploadPayload, version: 1 },
  // MediaAsset
  { entity: "mediaAsset", op: "insert", payload: makeMediaAsset(), version: 1 },
  { entity: "mediaAsset", op: "update", payload: makeMediaAsset(), version: 1 },
  { entity: "mediaAsset", op: "delete", payload: { id: "m-1" }, version: 1 },
  { entity: "mediaAsset", op: "upload", payload: uploadPayload, version: 1 },
  // AudioRecording
  { entity: "audioRecording", op: "insert", payload: makeAudioRecording(), version: 1 },
  { entity: "audioRecording", op: "update", payload: makeAudioRecording(), version: 1 },
  { entity: "audioRecording", op: "delete", payload: { id: "ar-1" }, version: 1 },
  { entity: "audioRecording", op: "upload", payload: uploadPayload, version: 1 },
  // AudioRange
  { entity: "audioRange", op: "insert", payload: makeAudioRange(), version: 1 },
  { entity: "audioRange", op: "update", payload: makeAudioRange(), version: 1 },
  { entity: "audioRange", op: "delete", payload: { id: "arn-1" }, version: 1 },
  { entity: "audioRange", op: "upload", payload: uploadPayload, version: 1 },
];

// --- Exhaustive consumer (compile-time guard via assertNever) ---

function describeEntry(e: OutboxEntry): string {
  switch (e.entity) {
    case "walkthrough":    return `walkthrough/${e.op}`;
    case "floor":          return `floor/${e.op}`;
    case "floorAsset":     return `floorAsset/${e.op}`;
    case "nodes":          return `nodes/${e.op}`;
    case "noteBlock":      return `noteBlock/${e.op}`;
    case "mediaAsset":     return `mediaAsset/${e.op}`;
    case "audioRecording": return `audioRecording/${e.op}`;
    case "audioRange":     return `audioRange/${e.op}`;
    default:               return assertNever(e);
  }
}

describe("typed outbox", () => {
  it("describes all 32 variants without throwing", () => {
    expect(ALL_ENTRIES.length).toBe(32);
    for (const entry of ALL_ENTRIES) {
      expect(describeEntry(entry)).toMatch(/^[a-zA-Z]+\/(insert|update|delete|upload)$/);
    }
  });

  it("covers every (entity, op) pair exactly once", () => {
    const seen = new Set<string>();
    for (const entry of ALL_ENTRIES) {
      const key = `${entry.entity}/${entry.op}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
    }
    expect(seen.size).toBe(32);
  });

  it("round-trips every variant through JSON.parse(JSON.stringify(entry))", () => {
    for (const entry of ALL_ENTRIES) {
      const round = JSON.parse(JSON.stringify(entry));
      expect(round).toEqual(entry);
    }
  });

  it("preserves top-level version through serialize", () => {
    for (const entry of ALL_ENTRIES) {
      const round = JSON.parse(JSON.stringify(entry));
      expect(round.version).toBe(entry.version);
      expect(typeof round.version).toBe("number");
    }
  });

  it("allows outbox version to differ from payload.version (D-08 dual-version)", () => {
    const node = makeNode();
    const entry = {
      entity: "nodes" as const,
      op: "update" as const,
      payload: { ...node, version: 7 },  // payload version newer
      version: 5,                         // outbox snapshot older
    };
    expect(entry.version).not.toBe(entry.payload.version);
    // Compile check: this typechecks because version lives at both levels independently.
  });

  it("assertNever throws if called at runtime (sanity check on the helper itself)", () => {
    expect(() => assertNever("oops" as never)).toThrow(Error);
  });

  it("documentation: removing a case from describeEntry causes a TS compile error", () => {
    // No runtime expectation — the proof is that `npx tsc --noEmit` fails if any
    // of the 8 entities is removed from the switch above. assertNever in default
    // is the compile-time enforcement mechanism.
    expect(true).toBe(true);
  });
});
```

The `entity: "nodes" as const` and `op: "update" as const` casts in the dual-version test ensure TypeScript narrows to a literal-typed variant (otherwise `entity: string` would match no variant).
  </action>
  <verify>
    <automated>cd packages/shared && npx vitest run outbox.test.ts</automated>
  </verify>
  <acceptance_criteria>
    - File `packages/shared/src/outbox.test.ts` exists.
    - File contains `function assertNever(x: never): never` (verbatim).
    - File contains `const ALL_ENTRIES: OutboxEntry[] = [` (verbatim).
    - File contains exactly 32 entries in `ALL_ENTRIES` (count `op:` occurrences inside the array — should be exactly 32).
    - File's switch over `e.entity` has exactly 8 case arms (count `case "` inside `describeEntry`).
    - `cd packages/shared && npx vitest run outbox.test.ts` exits 0 with all suites passing.
    - The "covers every (entity, op) pair exactly once" assertion confirms the fixture has no duplicates.
  </acceptance_criteria>
  <done>
    outbox.test.ts exists with 32-row ALL_ENTRIES fixture, describeEntry switch with assertNever default, four assertion suites (describes-all-32, no-duplicates, JSON-round-trip, version-preservation, dual-version, assertNever-runtime, compile-doc) — all green.
  </done>
</task>

<task type="auto">
  <name>Task 3: Append outbox barrel re-export to index.ts</name>
  <files>packages/shared/src/index.ts</files>
  <read_first>
    - packages/shared/src/index.ts (current state — Plan 01 added "./coords"; Plan 02 appends "./outbox")
    - .planning/phases/01-foundations-spikes/01-CONTEXT.md `<code_context>` line about index.ts re-exports being mandatory for new shared modules
  </read_first>
  <action>
Append exactly one line to `packages/shared/src/index.ts` after the existing `export * from "./coords"` line (which Plan 01 added):

Final state of `packages/shared/src/index.ts`:
```typescript
export * from "./audio";
export * from "./notes";
export * from "./naming";
export * from "./storage";
export * from "./sync";
export * from "./types";
export * from "./coords";
export * from "./outbox";
```

Do NOT touch any other line. The order matters only insofar as `./outbox` must come after `./types` (it depends on entity types) and after `./coords` (alphabetical-ish + already established by Plan 01). Both conditions hold by appending.
  </action>
  <verify>
    <automated>cd packages/shared && npx tsc -p tsconfig.json --noEmit && npx vitest run</automated>
  </verify>
  <acceptance_criteria>
    - `packages/shared/src/index.ts` contains the line `export * from "./outbox";`.
    - `packages/shared/src/index.ts` still contains the line `export * from "./coords";` (Plan 01's addition is intact).
    - `cd packages/shared && npx tsc -p tsconfig.json --noEmit` exits 0.
    - `cd packages/shared && npx vitest run` exits 0 (all coords + outbox + existing tests pass).
    - From the root, `npm run typecheck` exits 0.
  </acceptance_criteria>
  <done>
    index.ts re-exports both coords and outbox; full shared package typechecks and tests pass.
  </done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| Outbox producer ↔ consumer | Mobile mutates, web/server reads via Phase 5 sync; the union is the schema of the wire format |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-02-01 | Tampering | OutboxEntry (silent variant addition without consumer update) | mitigate | `assertNever` in default of consumer switches fails TypeScript compile when a new entity arm is added without updating consumers — verified by the documentation test in outbox.test.ts. |
| T-02-02 | Tampering | OutboxEntry (untyped payload allowing arbitrary structures) | mitigate | Per D-05, every variant has its own typed payload — no `payload: unknown`. The 32-row fixture demonstrates each payload type matches the entity type from types.ts. |
| T-02-03 | Tampering | Version field buried inside payload (Phase 5 fails to read it) | mitigate | Per D-08, `version: number` is at the variant root. The "preserves top-level version" test asserts this for all 32 variants. |
| T-02-04 | Information Disclosure | OutboxEntry persisted in SQLite contains entity payloads (potential PII) | accept | Phase 1 ships TYPES ONLY (D-07) — nothing is persisted in this phase. Phase 5 owns the persistence path and its threat surface (RLS, encrypted-at-rest SQLite, etc.). Phase 1 type design imposes no PII commitments. |
| T-02-05 | Repudiation | JSON.stringify silently drops Date / Map / Function in payloads | mitigate | Round-trip test asserts JSON.parse(JSON.stringify(entry)) deep-equals every variant — proves no non-serializable shapes slipped in. |
| T-02-06 | Denial of Service | Removing a variant breaks downstream consumers | mitigate | `assertNever` causes compile failure; downstream phases cannot ship a build that drops a variant without updating consumers. |
</threat_model>

<verification>
- `cd packages/shared && npx vitest run` exits 0 with all coords + outbox suites green.
- `cd packages/shared && npx tsc -p tsconfig.json --noEmit` exits 0.
- Root `npm run typecheck` exits 0.
- `grep -E '^import' packages/shared/src/outbox.ts` shows only the type-import from `./types` (module purity confirmed).
- ALL_ENTRIES has exactly 32 entries, no duplicate (entity, op) pairs, all JSON-serializable.
</verification>

<success_criteria>
- outbox.ts exists with 8 namespace × 4 op = 32 variants and a flat OutboxEntry union.
- Top-level `version: number` on every variant.
- Exhaustive switch with assertNever proves compile-time exhaustiveness.
- All 32 variants JSON-round-trip unchanged.
- Barrel re-export added in `index.ts`.
- Root `npm run typecheck` exits 0.
</success_criteria>

<output>
After completion, create `.planning/phases/01-foundations-spikes/01-02-SUMMARY.md` documenting:
- Final entity-discriminator literal choices (especially that Node uses `"nodes"` plural)
- Confirmation that AudioRange's non-SyncableEntity status was preserved (documented for Phase 5)
- Sample fixture sizing (32 entries, 8 entities × 4 ops)
- Any TypeScript-namespace caveats discovered during implementation
</output>
