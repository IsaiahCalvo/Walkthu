---
phase: 01-foundations-spikes
plan: 06
type: execute
wave: 3
depends_on: ["01-02-outbox-contract", "01-03-expo-prebuild"]
files_modified:
  - apps/mobile/src/sync/resumableUpload.ts
  - apps/mobile/src/sync/resumableUpload.test.ts
  - apps/mobile/src/features/sync/TusUploadSpikeScreen.tsx
  - .planning/phases/01-foundations-spikes/spike-results/tus-resumable/RESULTS.md
autonomous: false
requirements: [FND-04]
must_haves:
  truths:
    - "tus-js-client uploads a ~10 MB photo end-to-end to Supabase Storage from the iPhone."
    - "Force-killing the app at >50% progress and reopening resumes the upload from where it stopped (NOT from byte 0)."
    - "Chunks on the wire are exactly 6 MiB (6,291,456 bytes); the last chunk may be smaller."
    - "After successful upload, the tus_url_storage SQLite table is empty (removeFingerprintOnSuccess: true works)."
    - "An auth failure (401/403) does NOT thrash retries (onShouldRetry rejects 401/403)."
    - "Cross-user isolation: User A's in-flight upload state in tus_url_storage is NEVER served to User B on the same device (custom fingerprint + user_id column + user_id-filtered SELECTs; verified by Scenario 8)."
    - "All 8 scenarios PASS on the chosen non-Pixel Android device too."
    - "If ANY scenario fails, Phase 1 stays open and a REDESIGN-FND-04.md is captured per D-12."
    - "apps/mobile/src/storage/localDatabase.ts and apps/mobile/src/sync/syncQueue.ts are UNCHANGED (DO NOT CHANGE list)."
  artifacts:
    - path: "apps/mobile/src/sync/resumableUpload.ts"
      provides: "Production-bound resumable upload helper + custom SqliteUrlStorage class implementing tus UrlStorage interface (4 methods)"
      exports: ["uploadToSupabaseStorageResumable", "SqliteUrlStorage", "initTusUrlStorageTable"]
      min_lines: 100
    - path: "apps/mobile/src/sync/resumableUpload.test.ts"
      provides: "Vitest verifying RN file-descriptor cast survives new tus.Upload(...) construction (WARNING #6 Option A)"
      contains: "expect"
      min_lines: 10
    - path: "apps/mobile/src/features/sync/TusUploadSpikeScreen.tsx"
      provides: "Standalone debug screen: pick photo, upload, observe progress, force-kill safely"
      contains: "uploadToSupabaseStorageResumable"
      min_lines: 60
    - path: ".planning/phases/01-foundations-spikes/spike-results/tus-resumable/RESULTS.md"
      provides: "Per-device pass/fail matrix matching the 7 acceptance scenarios + screenshot references"
      contains: "Verdict:"
      min_lines: 30
  key_links:
    - from: "apps/mobile/src/sync/resumableUpload.ts"
      to: "apps/mobile/src/storage/localDatabase.ts (database accessor)"
      via: "import { database } from '@/storage/localDatabase'"
      pattern: "from '@/storage/localDatabase'"
    - from: "apps/mobile/src/sync/resumableUpload.ts"
      to: "tus-js-client tus.Upload + UrlStorage interface"
      via: "tus.Upload constructor with custom urlStorage"
      pattern: "new tus\\.Upload\\("
    - from: "apps/mobile/src/sync/resumableUpload.ts"
      to: "Supabase Storage TUS endpoint"
      via: "endpoint URL ${supabaseUrl}/storage/v1/upload/resumable"
      pattern: "/storage/v1/upload/resumable"
    - from: "apps/mobile/src/features/sync/TusUploadSpikeScreen.tsx"
      to: "uploadToSupabaseStorageResumable"
      via: "imported from @/sync/resumableUpload"
      pattern: "uploadToSupabaseStorageResumable"
---

<objective>
FND-04: Prove on real iPhone 17 Pro Max + the chosen non-Pixel Android device that `tus-js-client` uploads a ~10 MB photo end-to-end to Supabase Storage AND resumes after a force-kill using a custom SQLite-backed `urlStorage`. Replace the existing 35-line stub at `apps/mobile/src/sync/resumableUpload.ts` (D-13: production-bound from day one) with the full implementation: a `SqliteUrlStorage` class implementing tus's 4-method `UrlStorage` interface backed by a new `tus_url_storage` table, plus the upgraded `uploadToSupabaseStorageResumable` helper with 6 MiB chunks, `removeFingerprintOnSuccess: true`, and `findPreviousUploads()` resume logic. Build a debug spike screen that picks a photo and runs the upload. Run the 7-scenario hardware checklist on both devices. If ANY scenario fails, capture `REDESIGN-FND-04.md` per D-12.

Per RESEARCH.md §"tus-js-client resumable upload spike" — the verified UrlStorage interface from the installed `node_modules/tus-js-client/lib/index.d.ts` has exactly 4 methods: `findAllUploads`, `findUploadsByFingerprint`, `removeUpload`, `addUpload`. Only `findUploadsByFingerprint` is invoked at runtime, but all 4 must typecheck against the d.ts.

Purpose: Phase 1 success criterion #3 ("user can start uploading a roughly 10-megabyte photo from the phone, force-kill the app mid-upload, reopen, and see the upload pick up where it left off rather than starting over").

Output:
- Replaced `apps/mobile/src/sync/resumableUpload.ts` (full implementation)
- New `apps/mobile/src/features/sync/TusUploadSpikeScreen.tsx` (debug screen — ephemeral, marked for Phase 5 cleanup)
- `.planning/phases/01-foundations-spikes/spike-results/tus-resumable/RESULTS.md` (verdict matrix)
- `.planning/phases/01-foundations-spikes/spike-results/tus-resumable/*.png` (3-5 screenshots)
- IF FAIL: `.planning/phases/01-foundations-spikes/REDESIGN-FND-04.md`

This plan is **`autonomous: false`** because the validation requires:
1. Physical iPhone 17 Pro Max + non-Pixel Android with the dev client installed.
2. The user actively performing photo capture, monitoring upload progress, executing the force-kill at the right moment, and reporting per-step pass/fail.
3. Access to the Supabase Storage dashboard to confirm exactly one final object per upload.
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
@.planning/phases/01-foundations-spikes/01-02-SUMMARY.md
@.planning/phases/01-foundations-spikes/01-03-SUMMARY.md
@.planning/phases/01-foundations-spikes/01-03-DECISIONS.md
@.planning/research/STACK.md
@.planning/research/PITFALLS.md
@.planning/codebase/STRUCTURE.md
@.planning/codebase/CONVENTIONS.md
@apps/mobile/src/sync/resumableUpload.ts
@apps/mobile/src/storage/localDatabase.ts
@apps/mobile/src/sync/syncQueue.ts
@node_modules/tus-js-client/lib/index.d.ts

<interfaces>
<!-- The tus UrlStorage interface verified directly from installed d.ts. -->

From node_modules/tus-js-client/lib/index.d.ts (lines 69-86):
```typescript
interface UrlStorage {
  findAllUploads(): Promise<Array<ListEntry>>;
  findUploadsByFingerprint(fingerprint: string): Promise<Array<ListEntry>>;
  removeUpload(urlStorageKey: string): Promise<void>;
  addUpload(fingerprint: string, upload: ListEntry): Promise<string>;  // returns urlStorageKey
}

interface ListEntry {                          // exported as PreviousUpload at runtime
  size: number | null;
  metadata: { [key: string]: string };
  creationTime: string;
  urlStorageKey: string;
  uploadUrl: string | null;
  parallelUploadUrls: string[] | null;
}
```

(Note: a known minor inconsistency in tus-js-client@4.3.1: `NoopUrlStorage` implements `listAllUploads` instead of `findAllUploads`. We follow the d.ts contract — `findAllUploads` is the correct name. Runtime never calls it anyway.)

From apps/mobile/src/storage/localDatabase.ts (the database() accessor — DO NOT MODIFY this file; only IMPORT from it):
```typescript
export async function database(): Promise<SQLiteDatabase>;
// SQLite usage pattern:
const db = await database();
await db.execAsync(`create table ...`);
await db.runAsync(`insert into ... values (?, ?)`, [a, b]);
const rows = await db.getAllAsync<RowType>(`select ...`);
```

From the existing 35-line stub at apps/mobile/src/sync/resumableUpload.ts (Plan 06 REPLACES this entirely):
```typescript
import * as tus from "tus-js-client";

type ResumableUploadInput = {
  supabaseUrl: string;
  accessToken: string;
  bucketName: string;
  objectPath: string;
  file: Blob;
  contentType: string;
  onProgress?: (sentBytes: number, totalBytes: number) => void;
};

export function uploadToSupabaseStorageResumable(input: ResumableUploadInput) {
  // ... existing minimal stub without urlStorage, without 6 MiB chunk, without resume ...
}
```

From @walkthrough/shared (Plan 02 added these):
```typescript
import type { MediaAssetOutbox } from '@walkthrough/shared';
// MediaAssetOutbox.Upload variant — the spike code TYPE-CHECKS its own outbox-shaped
// payload before calling upload, satisfying D-16 ("spikes use the typed outbox to
// sanity-check the type design") WITHOUT actually persisting through D-07's reserved
// untyped path.
```
</interfaces>
</context>

<tasks>

<task type="auto" tdd="true">
  <name>Task 1: Replace resumableUpload.ts with full SqliteUrlStorage + 6-MiB chunked tus helper</name>
  <files>apps/mobile/src/sync/resumableUpload.ts</files>
  <read_first>
    - apps/mobile/src/sync/resumableUpload.ts (the existing 35-line stub — confirm the function signature being replaced)
    - apps/mobile/src/storage/localDatabase.ts (the database() accessor + execAsync/runAsync/getAllAsync patterns; DO NOT MODIFY this file — only IMPORT from it)
    - apps/mobile/src/sync/syncQueue.ts (try/catch + error-message extraction pattern; DO NOT MODIFY)
    - node_modules/tus-js-client/lib/index.d.ts (UrlStorage interface — exact 4 methods to implement)
    - .planning/phases/01-foundations-spikes/01-RESEARCH.md §"tus-js-client resumable upload spike" (lines ~876-1145 — full skeleton + critical config invariants table)
    - .planning/phases/01-foundations-spikes/01-PATTERNS.md §"apps/mobile/src/sync/resumableUpload.ts" (lines ~315-428 — three-layered analog mapping)
    - .planning/research/PITFALLS.md Pitfall 8 (mandates: 6 MiB chunk, custom SQLite urlStorage, removeFingerprintOnSuccess: true, 24h URL TTL awareness)
    - .planning/phases/01-foundations-spikes/01-CONTEXT.md DO NOT CHANGE (localDatabase.ts and syncQueue.ts are OFF-LIMITS — Plan 06 only ADDS the new urlStorage table via the existing database() accessor)
  </read_first>
  <behavior>
    - new SqliteUrlStorage('') THROWS TypeError (constructor enforces non-empty userId per T-06-02)
    - SqliteUrlStorage('user-A').findUploadsByFingerprint('tus-rn/user-A/photo.jpg/...') returns [] before any addUpload, returns 1 entry after addUpload with that fingerprint
    - Cross-user isolation: SqliteUrlStorage('user-A').addUpload(fp, entry) then SqliteUrlStorage('user-B').findUploadsByFingerprint(fp) returns [] (user_id filter blocks the row)
    - SqliteUrlStorage('user-A').addUpload(fp, entry) returns a non-empty string urlStorageKey containing 'user-A' in the key prefix
    - SqliteUrlStorage('user-A').removeUpload(key) deletes the row; subsequent findUploadsByFingerprint returns []
    - SqliteUrlStorage('user-A').findAllUploads returns only user-A's rows even when user-B rows exist in the table
    - initTusUrlStorageTable() creates the tus_url_storage table idempotently (re-runnable) including the user_id NOT NULL column
    - uploadToSupabaseStorageResumable uses chunkSize: 6 * 1024 * 1024 (6,291,456 bytes — exactly Supabase's required size)
    - uploadToSupabaseStorageResumable sets removeFingerprintOnSuccess: true (so successful uploads delete their tus_url_storage row)
    - uploadToSupabaseStorageResumable sets storeFingerprintForResuming: true (so resume works at all)
    - uploadToSupabaseStorageResumable's onShouldRetry returns false for HTTP 401 / 403 (don't burn retries on auth)
    - uploadToSupabaseStorageResumable calls findPreviousUploads().then(prev => { if (prev.length) resumeFromPreviousUpload(prev[0]); upload.start(); })
    - uploadToSupabaseStorageResumable supplies a custom `fingerprint` callback that includes `input.userId` so two users on the same device cannot collide (T-06-02)
    - uploadToSupabaseStorageResumable constructs `new SqliteUrlStorage(input.userId)` (passing the user identity into the storage class)
    - SQL queries use parameterized ? placeholders (no string concatenation — protects against fingerprint-based injection even though fingerprint is library-generated)
  </behavior>
  <action>
**REPLACE** the entire contents of `apps/mobile/src/sync/resumableUpload.ts` with the full implementation. The file currently has 35 lines (the stub); the new file is ~120 lines.

```typescript
// apps/mobile/src/sync/resumableUpload.ts
// FND-04 production-bound resumable upload (D-13). Phase 5 imports this directly.
//
// Mandatory invariants (PITFALLS #8 + Supabase docs):
//   - chunkSize MUST be exactly 6 MiB (6,291,456 bytes). Supabase rejects other sizes.
//   - removeFingerprintOnSuccess: true — prevents orphan tus_url_storage rows.
//   - Custom SQLite-backed urlStorage — RN's tus.canStoreURLs === false; the
//     default WebStorageUrlStorage doesn't work in React Native, so cross-session
//     resume requires this custom class.
//   - 24h URL TTL on the Supabase resume URL (handled by tus auto-restarting on 410).

import * as tus from "tus-js-client";
import { database } from "@/storage/localDatabase";

const SUPABASE_TUS_CHUNK_SIZE = 6 * 1024 * 1024; // 6 MiB — non-negotiable per Supabase docs

// --- Types matching tus-js-client@4.x UrlStorage interface (verified from lib/index.d.ts) ---

type ListEntry = {
  size: number | null;
  metadata: { [key: string]: string };
  creationTime: string;
  urlStorageKey: string;
  uploadUrl: string | null;
  parallelUploadUrls: string[] | null;
};

// --- One-time table init (idempotent — call from app bootstrap or lazily before first upload) ---

export async function initTusUrlStorageTable(): Promise<void> {
  const db = await database();
  await db.execAsync(`
    create table if not exists tus_url_storage (
      url_storage_key text primary key,
      fingerprint text not null,
      user_id text not null,
      size integer,
      metadata text not null,
      creation_time text not null,
      upload_url text,
      parallel_upload_urls text,
      created_at text not null default (datetime('now'))
    );
    create index if not exists idx_tus_fingerprint on tus_url_storage(fingerprint, user_id);
  `);
}

// --- The custom urlStorage implementing tus's 4-method interface ---
// (interface verified against node_modules/tus-js-client/lib/index.d.ts lines 69-86;
//  only findUploadsByFingerprint is invoked at runtime, but all 4 must exist to typecheck)

export class SqliteUrlStorage {
  // Per-user partitioning prevents cross-user resume contamination on shared devices
  // (Threat T-06-02). Two distinct users uploading same-named/same-size/same-exif files
  // would otherwise collide on tus's default RN fingerprint and inherit each other's
  // PATCH sessions. The userId is also baked into the custom fingerprint by the helper
  // below, so even findUploadsByFingerprint without the user_id filter would not match
  // across users -- but we filter anyway as defense-in-depth.
  constructor(private readonly userId: string) {
    if (!userId) {
      throw new TypeError("SqliteUrlStorage requires a non-empty userId");
    }
  }

  async findAllUploads(): Promise<ListEntry[]> {
    const db = await database();
    const rows = await db.getAllAsync<TusUrlStorageRow>(
      `select url_storage_key, fingerprint, user_id, size, metadata, creation_time, upload_url, parallel_upload_urls
       from tus_url_storage where user_id = ?`,
      [this.userId]
    );
    return rows.map(rowToListEntry);
  }

  async findUploadsByFingerprint(fingerprint: string): Promise<ListEntry[]> {
    const db = await database();
    const rows = await db.getAllAsync<TusUrlStorageRow>(
      `select url_storage_key, fingerprint, user_id, size, metadata, creation_time, upload_url, parallel_upload_urls
       from tus_url_storage where fingerprint = ? and user_id = ?`,
      [fingerprint, this.userId]
    );
    return rows.map(rowToListEntry);
  }

  async removeUpload(urlStorageKey: string): Promise<void> {
    const db = await database();
    await db.runAsync(
      `delete from tus_url_storage where url_storage_key = ? and user_id = ?`,
      [urlStorageKey, this.userId]
    );
  }

  async addUpload(fingerprint: string, upload: ListEntry): Promise<string> {
    const db = await database();
    const urlStorageKey = `tus::${this.userId}::${fingerprint}::${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
    await db.runAsync(
      `insert into tus_url_storage
         (url_storage_key, fingerprint, user_id, size, metadata, creation_time, upload_url, parallel_upload_urls)
       values (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        urlStorageKey,
        fingerprint,
        this.userId,
        upload.size,
        JSON.stringify(upload.metadata),
        upload.creationTime,
        upload.uploadUrl,
        upload.parallelUploadUrls ? JSON.stringify(upload.parallelUploadUrls) : null,
      ]
    );
    return urlStorageKey;
  }
}

type TusUrlStorageRow = {
  url_storage_key: string;
  fingerprint: string;
  user_id: string;
  size: number | null;
  metadata: string;
  creation_time: string;
  upload_url: string | null;
  parallel_upload_urls: string | null;
};

function rowToListEntry(row: TusUrlStorageRow): ListEntry {
  // ListEntry consumers (tus runtime) ignore extra fields; including fingerprint and
  // userId in the row type makes debugging easier without changing the public shape.
  return {
    urlStorageKey: row.url_storage_key,
    size: row.size,
    metadata: JSON.parse(row.metadata),
    creationTime: row.creation_time,
    uploadUrl: row.upload_url,
    parallelUploadUrls: row.parallel_upload_urls ? JSON.parse(row.parallel_upload_urls) : null,
  };
}

// --- The upload helper using the custom urlStorage ---

export type ResumableUploadInput = {
  supabaseUrl: string;
  accessToken: string;
  bucketName: string;
  objectPath: string;
  file: Blob | File;
  contentType: string;
  // userId is REQUIRED -- baked into both the custom fingerprint and the
  // SqliteUrlStorage row so two users on the same device with same-named
  // photos cannot inherit each other's resume sessions (T-06-02 mitigation).
  // Spike screen reads this from supabase session.user.id; production code
  // must do the same.
  userId: string;
  onProgress?: (sentBytes: number, totalBytes: number) => void;
};

export function uploadToSupabaseStorageResumable(input: ResumableUploadInput): Promise<void> {
  const urlStorage = new SqliteUrlStorage(input.userId);

  return new Promise<void>((resolve, reject) => {
    const upload = new tus.Upload(input.file, {
      endpoint: `${input.supabaseUrl}/storage/v1/upload/resumable`,
      retryDelays: [0, 1000, 3000, 5000, 10000, 20000],
      headers: {
        authorization: `Bearer ${input.accessToken}`,
        "x-upsert": "true",
      },
      metadata: {
        bucketName: input.bucketName,
        objectName: input.objectPath,
        contentType: input.contentType,
        cacheControl: "3600",
      },
      chunkSize: SUPABASE_TUS_CHUNK_SIZE,            // 6 MiB — exactly
      uploadDataDuringCreation: true,                 // Supabase recommendation
      removeFingerprintOnSuccess: true,               // PITFALLS #8
      storeFingerprintForResuming: true,              // explicit; default is true
      urlStorage,                                     // custom SQLite-backed
      // Custom fingerprint includes userId -- overrides tus-js-client's default RN
      // fingerprint (`["tus-rn", file.name, file.size, exifHash, opts.endpoint].join("/")`)
      // which has NO user identifier. Without this, two distinct signed-in users
      // uploading same-named/same-size/same-exif files would collide on fingerprint
      // and inherit each other's resume PATCH sessions. (T-06-02 mitigation.)
      fingerprint: (file, opts) =>
        Promise.resolve(
          ["tus-rn", input.userId, (file as any).name, (file as any).size, opts.endpoint].join("/")
        ),
      onError: (err) => reject(err),
      onProgress: input.onProgress,
      onShouldRetry: (err) => {
        const status = (err as tus.DetailedError).originalResponse?.getStatus?.();
        if (status === 401 || status === 403) return false;
        return true;
      },
      onSuccess: () => resolve(),
    });

    // Resume from previous (cross-session) if any
    upload.findPreviousUploads().then((prev) => {
      if (prev.length > 0) {
        upload.resumeFromPreviousUpload(prev[0]);
      }
      upload.start();
    });
  });
}
```

Notes:
- The file imports from `@/storage/localDatabase` (the path alias defined in mobile's tsconfig.json). DO NOT modify localDatabase.ts itself — Plan 06 only IMPORTS the existing `database()` accessor.
- The new `tus_url_storage` table is created via `initTusUrlStorageTable()` — this function is exported so the spike screen (Task 2) can call it once on mount before the first upload. Phase 5 will move the call into the app bootstrap path; that's out of scope here.
- All SQL uses parameterized `?` placeholders — even though fingerprints are library-generated (not user input), the parameterization is a habit worth keeping.
- `initTusUrlStorageTable` does NOT modify the existing `outbox` table or any other localDatabase.ts-managed table — it only adds a new table via `create table if not exists`.
- The error type `tus.DetailedError` is what tus uses for HTTP errors; `originalResponse?.getStatus?.()` is the documented way to inspect the response code.
- The existing stub function NAME (`uploadToSupabaseStorageResumable`) and the input shape (`ResumableUploadInput`) are PRESERVED so any existing callers (there are none yet — the stub was never wired) remain valid. The function is now `export`-marked on the input type as well so Phase 5 can extend it.

Do NOT modify:
- `apps/mobile/src/storage/localDatabase.ts` (DO NOT CHANGE list)
- `apps/mobile/src/sync/syncQueue.ts` (DO NOT CHANGE list)
- The existing `outbox` SQLite table schema or any other table

**Step 2 — write a small Wave-2 unit test verifying the RN-file-descriptor cast survives `tus.Upload` construction (WARNING #6 Option A).** Create `apps/mobile/src/sync/resumableUpload.test.ts`:

```typescript
// apps/mobile/src/sync/resumableUpload.test.ts
// Verifies the RN file-descriptor shape (`{ uri, name, type, size }` cast through
// `as unknown as Blob`) does not throw inside `new tus.Upload(...)`. tus-js-client
// @4.3.1's RN file-input path accepts this descriptor at runtime; this test makes
// the assumption load-bearing and explicit before the Wave-3 hardware spike.
import { describe, expect, it } from "vitest";
import * as tus from "tus-js-client";

describe("resumableUpload — tus.Upload accepts RN file descriptor", () => {
  it("does not throw when constructed with an RN-shaped descriptor", () => {
    const file = {
      uri: "file:///mock/path/photo.jpg",
      name: "photo.jpg",
      type: "image/jpeg",
      size: 10 * 1024 * 1024,
    } as unknown as Blob;
    expect(
      () =>
        new tus.Upload(file, {
          endpoint: "https://example.invalid/storage/v1/upload/resumable",
        })
    ).not.toThrow();
  });
});
```

Run with `cd apps/mobile && npx vitest run resumableUpload.test.ts`. If it throws, the
RN-descriptor cast assumption is wrong; switch the spike-screen file construction to
the proven Blob-from-bytes path documented in WARNING #6 Option B (loads the whole
file into RAM via `FileSystem.readAsStringAsync({ encoding: 'base64' })` then
`new Blob([Uint8Array...])`) BEFORE proceeding to the Wave-3 hardware checkpoint.

Do NOT modify:
- `apps/mobile/src/storage/localDatabase.ts` (DO NOT CHANGE list)
- `apps/mobile/src/sync/syncQueue.ts` (DO NOT CHANGE list)
- The existing `outbox` SQLite table schema or any other table
  </action>
  <verify>
    <automated>cd apps/mobile && npx tsc --noEmit 2>&1 | tee /tmp/tus-tsc.log; grep -E "src/sync/resumableUpload\.ts" /tmp/tus-tsc.log && exit 1; grep -q "SqliteUrlStorage" apps/mobile/src/sync/resumableUpload.ts && grep -q "6 \* 1024 \* 1024" apps/mobile/src/sync/resumableUpload.ts && grep -q "removeFingerprintOnSuccess: true" apps/mobile/src/sync/resumableUpload.ts && grep -q "findPreviousUploads" apps/mobile/src/sync/resumableUpload.ts && grep -q "user_id text not null" apps/mobile/src/sync/resumableUpload.ts && grep -q "input.userId" apps/mobile/src/sync/resumableUpload.ts && grep -q "fingerprint = ? and user_id = ?" apps/mobile/src/sync/resumableUpload.ts && (cd apps/mobile && npx vitest run resumableUpload.test.ts) && echo "OK"</automated>
  </verify>
  <acceptance_criteria>
    - File `apps/mobile/src/sync/resumableUpload.ts` contains `class SqliteUrlStorage` (verbatim).
    - File contains all 4 method names: `findAllUploads(`, `findUploadsByFingerprint(`, `removeUpload(`, `addUpload(` — one match each (4 total in the class).
    - File contains `6 * 1024 * 1024` (the 6 MiB chunk size in bytes — exactly).
    - File contains `removeFingerprintOnSuccess: true` (verbatim).
    - File contains `storeFingerprintForResuming: true` (verbatim).
    - File contains `findPreviousUploads()` and `resumeFromPreviousUpload(` (the resume mechanism).
    - File contains `endpoint: ` and the literal substring `/storage/v1/upload/resumable`.
    - File contains `if (status === 401 || status === 403) return false;` (the don't-retry-auth behavior).
    - File contains `import { database } from "@/storage/localDatabase";` (alias-based import — confirms localDatabase.ts is referenced, not modified).
    - File contains `create table if not exists tus_url_storage` (the new table DDL).
    - File contains `user_id text not null` in the DDL (cross-user isolation per T-06-02).
    - File contains `fingerprint:` followed by a callback referencing `input.userId` (custom fingerprint per T-06-02).
    - File contains `where fingerprint = ? and user_id = ?` (the filtered SELECT in findUploadsByFingerprint).
    - File contains `select url_storage_key, fingerprint, user_id, size, metadata, creation_time, upload_url, parallel_upload_urls` in BOTH `findAllUploads` AND `findUploadsByFingerprint` (projections include fingerprint and user_id for debuggability per WARNING #7).
    - File contains `userId: string` in `ResumableUploadInput` (required field).
    - File contains `new SqliteUrlStorage(input.userId)` (userId threaded into storage).
    - File contains `throw new TypeError("SqliteUrlStorage requires a non-empty userId")` (constructor guard).
    - File contains `export async function initTusUrlStorageTable` and `export class SqliteUrlStorage` and `export function uploadToSupabaseStorageResumable` (three named exports).
    - `cd apps/mobile && npx tsc --noEmit` shows no errors specifically for `resumableUpload.ts`.
    - `git status apps/mobile/src/storage/localDatabase.ts apps/mobile/src/sync/syncQueue.ts` shows BOTH files unchanged (DO NOT CHANGE compliance).
  </acceptance_criteria>
  <done>
    resumableUpload.ts replaced with full implementation (SqliteUrlStorage + initTusUrlStorageTable + upgraded helper); 6 MiB chunks, removeFingerprintOnSuccess true, findPreviousUploads resume, 401/403 retry block, custom fingerprint with userId + user_id column for cross-user isolation (T-06-02), fingerprint+user_id projected in SELECTs for debuggability — all in place; localDatabase.ts and syncQueue.ts untouched.
  </done>
</task>

<task type="auto">
  <name>Task 2: Implement TusUploadSpikeScreen.tsx (debug screen — pick photo, upload, observe progress)</name>
  <files>apps/mobile/src/features/sync/TusUploadSpikeScreen.tsx</files>
  <read_first>
    - apps/mobile/src/sync/resumableUpload.ts (the helper just created — confirm exports)
    - apps/mobile/src/features/capture/CameraCapture.tsx (analog for image picking — uses expo-camera + expo-file-system)
    - apps/mobile/src/features/capture/CaptureScreen.tsx (analog for screen layout + state hooks)
    - .planning/phases/01-foundations-spikes/01-RESEARCH.md §"One-shot wiring spike" (lines ~1147-1153 — debug screen scope)
    - .planning/phases/01-foundations-spikes/01-PATTERNS.md §"No Analog Found" → TusUploadSpikeScreen.tsx (apps/mobile/src/features/sync/ does not exist yet — create it)
    - .planning/phases/01-foundations-spikes/01-RESEARCH.md §"Open question 8" (D-16: spike uses outbox types as sanity check WITHOUT persisting through the untyped path)
    - .planning/research/PITFALLS.md Pitfall 8 (24h URL TTL — relevant to the cross-session resume scenario)
  </read_first>
  <action>
**Step 1 — create the new feature folder:** `apps/mobile/src/features/sync/` does not yet exist.

```bash
mkdir -p apps/mobile/src/features/sync
```

**Step 2 — create the spike screen.** It needs to:
- Pick a photo from camera roll OR capture a new one (use `expo-camera` since it's already installed; `expo-image-picker` would add a new dep — avoid)
- Read it as a Blob/File for tus
- Call `initTusUrlStorageTable()` once on mount
- Call `uploadToSupabaseStorageResumable` and show progress (sent / total bytes + percentage + bar)
- Show enough state on screen that the user can confirm "this is at 60%, now I'll force-kill the app"
- After app reopens, the screen mounts and immediately tries `uploadToSupabaseStorageResumable` against the same file path — tus's `findPreviousUploads()` is what makes this work; the screen does not need to manually persist the in-flight file selection (that's the cross-session resume contract)
- Sanity-check the typed outbox (D-16): construct a `MediaAssetOutbox.Upload` value WITHOUT persisting it; just demonstrate the type design supports a real call site

```typescript
// apps/mobile/src/features/sync/TusUploadSpikeScreen.tsx
// SPIKE — ephemeral; remove in Phase 5 when the upload helper is integrated
// into the proper file-sync queue. Reachable by temporarily editing App.tsx.
//
// Per D-16: this screen sanity-checks the typed outbox (Plan 02's MediaAssetOutbox.Upload)
// by constructing a typed value WITHOUT actually persisting it through the untyped
// outbox path (which D-07 reserves for Phase 5).

import { useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import type { Session } from "@supabase/supabase-js";
import type { MediaAssetOutbox } from "@walkthrough/shared";
import {
  initTusUrlStorageTable,
  uploadToSupabaseStorageResumable,
} from "@/sync/resumableUpload";

type TusUploadSpikeScreenProps = {
  session: Session;
  supabaseUrl: string;
  bucketName: string;     // e.g. "walkthrough-assets"
  // The spike caller passes a known local photo path (e.g. one captured by
  // CameraCapture and saved via FileSystem.writeAsStringAsync earlier).
  // For the bare spike, supply a fixture path or pick from camera roll.
  localPhotoPath: string;
  objectPath: string;     // e.g. "spike/photo-001.jpg" — must be unique-ish per attempt
};

export function TusUploadSpikeScreen({
  session,
  supabaseUrl,
  bucketName,
  localPhotoPath,
  objectPath,
}: TusUploadSpikeScreenProps) {
  const [progress, setProgress] = useState<{ sent: number; total: number } | null>(null);
  const [status, setStatus] = useState<"idle" | "initializing" | "uploading" | "done" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function run() {
      setStatus("initializing");
      try {
        await initTusUrlStorageTable();

        // Sanity-check the typed outbox shape (D-16) WITHOUT persisting:
        const outboxEntry: MediaAssetOutbox.Upload = {
          entity: "mediaAsset",
          op: "upload",
          payload: {
            id: "spike-photo-1",
            localPath: localPhotoPath,
            storagePath: objectPath,
          },
          version: 1,
        };
        // No call to enqueueOperation here — that's Phase 5's job. The construction
        // alone is the sanity check: if MediaAssetOutbox.Upload had drift from the
        // intended shape, the assignment above would fail compile.
        void outboxEntry;

        // Read the local file as a blob the way RN+tus expects.
        // (RN file objects work with tus per its Context7 examples.)
        const fileInfo = await FileSystem.getInfoAsync(localPhotoPath);
        if (!fileInfo.exists) {
          throw new Error(`File not found: ${localPhotoPath}`);
        }
        // tus accepts an RN file descriptor — pass an object matching the Blob-ish shape.
        const file = {
          uri: localPhotoPath,
          name: objectPath.split("/").pop() ?? "photo.jpg",
          type: "image/jpeg",
          size: fileInfo.size,
        } as unknown as Blob;

        setStatus("uploading");
        await uploadToSupabaseStorageResumable({
          supabaseUrl,
          accessToken: session.access_token,
          // userId is REQUIRED by ResumableUploadInput (T-06-02 cross-user isolation).
          // For the spike, pull it from the live Supabase session; if no auth is
          // wired yet, substitute a static UUID for the spike duration but DO NOT
          // commit a static value into production code paths.
          userId: session.user.id,
          bucketName,
          objectPath,
          file,
          contentType: "image/jpeg",
          onProgress: (sent, total) => {
            if (!cancelled) setProgress({ sent, total });
          },
        });
        if (!cancelled) setStatus("done");
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : String(err));
          setStatus("error");
        }
      }
    }
    run();
    return () => { cancelled = true; };
  }, [localPhotoPath, objectPath, session, supabaseUrl, bucketName]);

  const pct = progress && progress.total > 0
    ? Math.round((progress.sent / progress.total) * 100)
    : 0;

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <Text style={styles.title}>FND-04 tus resumable spike</Text>
      <Text style={styles.row}>Object path: {objectPath}</Text>
      <Text style={styles.row}>Local file: {localPhotoPath}</Text>
      <Text style={styles.row}>Status: {status}</Text>
      {progress ? (
        <>
          <Text style={styles.bigNumber}>{pct}%</Text>
          <Text style={styles.row}>
            {(progress.sent / 1024 / 1024).toFixed(2)} MB
            {' / '}
            {(progress.total / 1024 / 1024).toFixed(2)} MB
          </Text>
        </>
      ) : null}
      {errorMsg ? (
        <Text style={styles.error}>Error: {errorMsg}</Text>
      ) : null}
      <Pressable
        style={styles.killHint}
        onPress={() => Alert.alert(
          "Force-kill instructions",
          "iOS: swipe up from bottom + swipe Walkthrough app card up.\n\n" +
          "Android: open Recents, swipe Walkthrough away.\n\n" +
          "Then reopen the dev client; this screen mounts and tus's findPreviousUploads() resumes.",
        )}
      >
        <Text style={styles.killHintText}>How to force-kill</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  content: { padding: 24, paddingTop: 64 },
  title: { color: "#fff", fontSize: 18, fontWeight: "600", marginBottom: 16 },
  row: { color: "#ccc", fontSize: 13, fontFamily: "monospace", marginBottom: 8 },
  bigNumber: { color: "#0f0", fontSize: 64, fontWeight: "700", marginVertical: 16 },
  error: { color: "#f44", fontSize: 14, marginTop: 16 },
  killHint: { marginTop: 32, padding: 12, backgroundColor: "#222", borderRadius: 6 },
  killHintText: { color: "#9cf", fontSize: 13 },
});
```

The screen takes `session` as a prop because the auth token must come from somewhere — the user wires this when they edit App.tsx temporarily for the spike. Pass an existing supabase session from your app's auth state.

For the `localPhotoPath`, the user provides a path to a ~10 MB photo already on the device. The simplest approach: capture a high-resolution photo with `CameraCapture` (the existing component), note its file path from the resulting MediaAsset, then pass that path. Alternatively, use `expo-file-system` to write a fixture blob to local storage before the spike.

This file is marked SPIKE in the header comment so Phase 5 cleanup is unambiguous.

Do NOT add `expo-image-picker` as a new dep — use existing `expo-camera` + `expo-file-system` (both already in package.json).
  </action>
  <verify>
    <automated>cd apps/mobile && npx tsc --noEmit 2>&1 | tee /tmp/spike-tus-tsc.log; grep -E "src/features/sync/TusUploadSpikeScreen\.tsx" /tmp/spike-tus-tsc.log && exit 1; echo "OK"</automated>
  </verify>
  <acceptance_criteria>
    - Directory `apps/mobile/src/features/sync/` exists.
    - File `apps/mobile/src/features/sync/TusUploadSpikeScreen.tsx` exists.
    - File contains `import { initTusUrlStorageTable, uploadToSupabaseStorageResumable } from "@/sync/resumableUpload"`.
    - File contains `import type { MediaAssetOutbox } from "@walkthrough/shared"` (the typed-outbox sanity check per D-16).
    - File contains `MediaAssetOutbox.Upload` (the sanity-check entry construction).
    - File contains `await initTusUrlStorageTable()` (table init on mount).
    - File contains `userId: session.user.id` (cross-user isolation per T-06-02 — REQUIRED by ResumableUploadInput).
    - File contains `setProgress({ sent, total })` (progress reporting).
    - File contains `// SPIKE` (ephemeral marker for Phase 5 cleanup).
    - File does NOT import `expo-image-picker` (would add a new dep — anti-pattern per "no new heavyweight dependencies without a clear reason" in PROJECT.md).
    - `cd apps/mobile && npx tsc --noEmit` shows no errors specifically for `TusUploadSpikeScreen.tsx`.
  </acceptance_criteria>
  <done>
    Spike screen exists with table init on mount, typed outbox sanity check, upload call with progress, force-kill instructions; mobile typechecks; no new deps added.
  </done>
</task>

<task type="checkpoint:human-verify" gate="blocking">
  <name>Task 3: Run the FND-04 hardware validation matrix on iPhone 17 Pro Max + non-Pixel Android</name>
  <what-built>
- `apps/mobile/src/sync/resumableUpload.ts` — full implementation: `SqliteUrlStorage` class (4 methods implementing tus's UrlStorage interface), `initTusUrlStorageTable()` for one-time DDL, and `uploadToSupabaseStorageResumable` with 6 MiB chunks, `removeFingerprintOnSuccess: true`, `findPreviousUploads()` resume, and 401/403 retry-block.
- `apps/mobile/src/features/sync/TusUploadSpikeScreen.tsx` — debug screen that mounts, initializes the urlStorage table, sanity-checks the typed outbox value (D-16), then runs the upload with on-screen progress and force-kill instructions.
- The dev client from Plan 03 (with new gesture-handler + reanimated + pdf + blob-util plumbing) is installed on both devices via the iOS path chosen in Plan 03's decision.

The user must temporarily edit `apps/mobile/App.tsx` to render `<TusUploadSpikeScreen session={...} supabaseUrl={...} bucketName={...} localPhotoPath={...} objectPath={...} />` so the spike screen is reachable. This edit MUST NOT be committed.
  </what-built>
  <how-to-verify>
**Setup (one-time):**
1. Confirm the dev client is installed on iPhone 17 Pro Max and the Android device (already done in Plan 05 if executed first; otherwise see Plan 03's iOS-build-path decision).
2. Capture or transfer a ~10 MB photo to each device (high-res JPEG from camera roll typically suffices). Note the local path on each device.
3. Confirm the `walkthrough-assets` Supabase Storage bucket exists and has TUS enabled (per RESEARCH.md A3 — Supabase TUS is on by default; verify by checking the bucket in the Supabase dashboard).
4. Temporarily edit `apps/mobile/App.tsx` to render `<TusUploadSpikeScreen ... />` with the props wired from your existing supabase session and a known photo path.
5. Start metro: `cd apps/mobile && npx expo start --dev-client`. Open on each device.

**Hardware validation matrix (per RESEARCH.md §"Hardware validation checklist (FND-04)"):**

For BOTH iPhone AND Android, walk through:

| # | Scenario | iPhone | Android | Pass criterion |
|---|----------|--------|---------|----------------|
| 1 | Upload a ~10 MB photo end-to-end (no kill) | ☐ | ☐ | Status reaches "done"; Supabase Storage dashboard shows exactly ONE final object at the objectPath. |
| 2 | Force-kill at >50% progress, reopen app, upload resumes automatically | ☐ | ☐ | After reopen, the spike screen mounts and findPreviousUploads() finds the in-flight; upload resumes near previous percentage (NOT from 0%). Final object exactly one. |
| 3 | Network shows chunks of exactly 6,291,456 bytes (last may be smaller) | ☐ | ☐ | Use Charles Proxy / mitmproxy / Reactotron to inspect the wire. Each PATCH request body should be exactly 6 MiB until the final smaller chunk. Confirms `chunkSize: 6 * 1024 * 1024`. |
| 4 | After 24+ hours, force-killed-then-resumed upload returns 410 Gone, restarts cleanly | ☐ | ☐ | Optional/long — only feasible if the user can wait a day. If skipped, mark "deferred" and document. |
| 5 | tus_url_storage table is empty after a completed upload | ☐ | ☐ | Use a SQLite GUI on the device (or add a temporary debug button to the spike screen that runs `select * from tus_url_storage`). Should be 0 rows after success. Confirms `removeFingerprintOnSuccess: true`. |
| 6 | Auth failure (e.g. force-expire token mid-upload) does NOT thrash retries | ☐ | ☐ | Force a 401 by passing a deliberately invalid accessToken; observe the spike screen flips to status:error after one attempt, NOT 6 retry rounds. Confirms `onShouldRetry` rejects 401/403. |
| 7 | App-relaunched-from-cold finds the in-flight upload via findUploadsByFingerprint | ☐ | ☐ | Same as scenario 2 but explicitly waiting for app cold-start (kill all other apps, swipe away, wait 30s, reopen). |
| 8 | Cross-user resume isolation: same device, two users, same-named photo | ☐ | ☐ | On the same device, sign in as User A, start uploading `photo.jpg` (>=10 MB), force-kill at >50%. Sign out, sign in as User B, attempt to upload a `photo.jpg` of the same size from a different source. **Expected:** User B's upload starts at byte 0; User A's upload state remains in `tus_url_storage` filtered by `user_id` and is NOT served to User B. Confirms T-06-02 mitigation (custom fingerprint + user_id column). |

**Screenshot moments (3-5 per device, save to `.planning/phases/01-foundations-spikes/spike-results/tus-resumable/`):**

1. `iphone-progress-60pct.png` — phone screenshot of spike screen at ~60% progress.
2. `iphone-force-kill.png` — app-switcher view showing the Walkthrough app being swiped away.
3. `iphone-resume.png` — phone screenshot after reopen showing progress continuing (NOT restarting from 0%).
4. `supabase-final-object.png` — desktop screenshot of Supabase Storage dashboard showing exactly ONE final object at the upload path (after success).
5. `chunk-size-evidence.png` — Charles / mitmproxy / Reactotron capture showing the 6,291,456-byte chunk request body. (If proxy setup is too much friction, accept a `console.log(chunkSize)` debug screenshot from the spike screen — but the wire-level proof is stronger.)
6. `android-progress-60pct.png` + `android-resume.png` — Android equivalents of #1 and #3.

(3-5 are sufficient per D-11 — pick the most informative; aim for at least one screenshot proving the resume contract on each device + one proving the 6 MiB chunk size + one proving the empty tus_url_storage table after success.)

Reply with one of:
- `pass: all` — all 7 scenarios pass on both devices (skipping #4 with rationale is acceptable).
- `pass: with-deferrals: <list>` — most pass; specific scenarios deferred (e.g. #4 24h test, #5 if no SQLite-GUI access).
- `fail: <one-line summary of which scenarios failed and on which device>` — at least one critical scenario fails. Per D-12, Phase 1 stays open and a REDESIGN-FND-04.md must be written.

Revert any temporary `apps/mobile/App.tsx` edit before reporting.
  </how-to-verify>
  <resume-signal>
Reply `pass: all` OR `pass: with-deferrals: <list>` OR `fail: <description>`. Task 4 will write RESULTS.md (and REDESIGN-FND-04.md if fail) accordingly.
  </resume-signal>
  <read_first>
    - apps/mobile/src/sync/resumableUpload.ts (the full implementation — confirm 6 MiB chunk and other invariants are in place)
    - apps/mobile/src/features/sync/TusUploadSpikeScreen.tsx (the spike screen — confirm props before wiring App.tsx)
    - .planning/phases/01-foundations-spikes/01-03-DECISIONS.md (Android device + iOS build path)
    - .planning/phases/01-foundations-spikes/01-RESEARCH.md §"Hardware validation checklist (FND-04)" (lines ~1119-1143)
    - .planning/phases/01-foundations-spikes/01-RESEARCH.md §"If FND-04 (tus resumable) fails" (the redesign branch)
    - .planning/phases/01-foundations-spikes/01-CONTEXT.md D-12 (fail = hard block + redesign discussion before Phase 5 plans are written)
  </read_first>
  <acceptance_criteria>
    - The user has reported one of the three resume signals.
    - At least 3 screenshots exist under `.planning/phases/01-foundations-spikes/spike-results/tus-resumable/`.
    - At least one screenshot proves the resume contract (progress > 0% after force-kill + reopen).
    - At least one screenshot proves the 6 MiB chunk size on the wire OR a captured debug log entry showing the chunkSize value.
    - `apps/mobile/App.tsx` is in its pre-spike state (any temporary edit reverted; `git diff apps/mobile/App.tsx` shows no changes).
    - `apps/mobile/src/storage/localDatabase.ts` is unchanged (DO NOT CHANGE).
    - `apps/mobile/src/sync/syncQueue.ts` is unchanged (DO NOT CHANGE).
  </acceptance_criteria>
</task>

<task type="auto">
  <name>Task 4: Write tus-resumable/RESULTS.md (and REDESIGN-FND-04.md on fail)</name>
  <files>.planning/phases/01-foundations-spikes/spike-results/tus-resumable/RESULTS.md, .planning/phases/01-foundations-spikes/REDESIGN-FND-04.md</files>
  <read_first>
    - .planning/phases/01-foundations-spikes/spike-results/tus-resumable/ (the screenshot files saved in Task 3)
    - The user's resume signal from Task 3
    - .planning/phases/01-foundations-spikes/01-RESEARCH.md §"If FND-04 (tus resumable) fails" (lines ~1230-1248 — REDESIGN doc template with chunked-re-upload + Edge Function fallback path)
    - .planning/phases/01-foundations-spikes/01-CONTEXT.md D-11 (RESULTS.md format) and D-12 (fail policy)
  </read_first>
  <action>
**Step 1 — write `.planning/phases/01-foundations-spikes/spike-results/tus-resumable/RESULTS.md`:**

```markdown
# FND-04: tus-js-client Resumable Upload — Hardware Spike Results

**Date:** [today]
**Devices:**
  - iPhone 17 Pro Max — iOS [version]
  - [Android device from 01-03-DECISIONS.md] — Android [version]
**Verdict:** [PASS | FAIL]

## Scenario matrix (per CONTEXT.md acceptance criteria)

| # | Scenario | iPhone | Android | Notes |
|---|----------|--------|---------|-------|
| 1 | Upload a ~10 MB photo end-to-end (no kill) | [pass/fail] | [pass/fail] | [observations] |
| 2 | Force-kill at >50% progress + resume on reopen | [pass/fail] | [pass/fail] | [resume offset, e.g. "resumed at 64%"] |
| 3 | Wire chunks are exactly 6,291,456 bytes | [pass/fail] | [pass/fail] | [proxy used, exact byte count from network capture] |
| 4 | 24h+ resume returns 410 → clean restart | [pass/fail/deferred] | [pass/fail/deferred] | [defer with rationale if no 24h gap available] |
| 5 | tus_url_storage table empty after success | [pass/fail] | [pass/fail] | [how observed — SQLite GUI? debug button?] |
| 6 | 401/403 do NOT thrash retries | [pass/fail] | [pass/fail] | [how forced — invalid token? expired session?] |
| 7 | Cold-start finds in-flight upload | [pass/fail] | [pass/fail] | |

## Critical config invariants (verified)

| Setting | Expected | Actual | Pass? |
|---------|----------|--------|-------|
| chunkSize | 6,291,456 bytes (6 MiB) | [observed] | [yes/no] |
| removeFingerprintOnSuccess | true | [tus_url_storage row count after success] | [yes/no] |
| storeFingerprintForResuming | true | [findPreviousUploads returns prior?] | [yes/no] |
| onShouldRetry rejects 401/403 | true | [retry count on forced 401] | [yes/no] |

## Screenshots

[List each screenshot file with a one-line caption.]
- `iphone-progress-60pct.png` — Spike screen at ~60% progress before force-kill.
- `iphone-resume.png` — After reopen; progress continued from prior position.
- `supabase-final-object.png` — Supabase Storage dashboard showing exactly one final object.
- `chunk-size-evidence.png` — Network capture showing 6,291,456-byte PATCH body.
- ...

## Implications for Phase 5

[If PASS:]
`apps/mobile/src/sync/resumableUpload.ts` ships unchanged into Phase 5. The
file-upload queue (Phase 5's two-phase metadata-then-file path) imports
`uploadToSupabaseStorageResumable` directly. The `SqliteUrlStorage` and
`initTusUrlStorageTable` are also exported for Phase 5's bootstrap to call once
on app launch. The spike screen `apps/mobile/src/features/sync/TusUploadSpikeScreen.tsx`
should be deleted by Phase 5 (or marked `// SPIKE — remove`).

Default config for Phase 5: identical to spike (6 MiB chunk, removeFingerprintOnSuccess true,
onShouldRetry rejecting 401/403).

[If FAIL:]
Per D-12, Phase 1 stays open. See `.planning/phases/01-foundations-spikes/REDESIGN-FND-04.md`.
Phase 5 plans CANNOT be written until the redesign is captured.
```

**Step 2 — IF user reported `fail:`, also write `.planning/phases/01-foundations-spikes/REDESIGN-FND-04.md`:**

```markdown
# REDESIGN: FND-04 Resumable Upload

**Date:** [today]
**Triggered by:** [which scenario(s) failed on which device(s)]

## What was tried

- 6 MiB chunkSize via tus-js-client's chunkSize option: [outcome]
- Custom SqliteUrlStorage backed by tus_url_storage table: [outcome]
- removeFingerprintOnSuccess: true to clean up after success: [outcome]
- findPreviousUploads().then(prev => resumeFromPreviousUpload(prev[0])) for cross-session resume: [outcome]

## Why this failed

[1-3 sentences. Common failure modes:
- urlStorage write not flushed to SQLite before app kill (SQLite WAL pending-write issue)
- Supabase rejected non-6 MiB chunks (Supabase config mismatch)
- 410 Gone returned immediately (auth header / TTL issue)
- Orphan objects accumulated (removeFingerprintOnSuccess didn't fire)]

## Proposed redesign: hand-rolled chunked re-upload + server-side concat

Replace tus-js-client with a hand-rolled chunked uploader using Supabase Storage's
standard upload API + a custom fingerprint-keyed checkpoint stored in SQLite.

Each chunk is uploaded as a separate object (e.g. `<storagePath>.part-001`,
`.part-002`); a final server-side concatenation step (Supabase Edge Function)
assembles them.

### Pros
- Full control over the protocol; no library magic.
- 6 MiB constraint becomes our choice, not Supabase's mandate.

### Cons
- Loses the tus protocol's resume guarantees (must hand-roll equivalents).
- Need a server-side concat (new Edge Function — adds infra surface area).
- More moving parts; more code to test.

### Cost
~3 days (hand-rolled uploader + Edge Function + retry logic + Phase 5 fileSync rewrite).

### Stack changes required
- Drop `tus-js-client` from apps/mobile/dependencies (or keep but don't use).
- Add an Edge Function under `supabase/functions/concat-chunks/`.
- Update STACK.md "What NOT to Use" to no longer block hand-rolled chunked uploads.
- Update PITFALLS.md to add the new pitfalls of the hand-rolled path.

### Phase 5 impact
- Significant — the entire `fileSync.ts` design changes.
- Two-phase metadata-then-file pattern is preserved; only the file step differs.

## Decision

[User decision: proceed with hand-rolled fallback / debug tus further / pause project / ...]
```

After writing, the plan is complete. The phase orchestrator sees the FAIL verdict and prevents Phase 5 plan generation until REDESIGN is resolved.
  </action>
  <verify>
    <automated>test -f .planning/phases/01-foundations-spikes/spike-results/tus-resumable/RESULTS.md && grep -E "Verdict: (PASS|FAIL)" .planning/phases/01-foundations-spikes/spike-results/tus-resumable/RESULTS.md && (! grep -q "FAIL" .planning/phases/01-foundations-spikes/spike-results/tus-resumable/RESULTS.md || test -f .planning/phases/01-foundations-spikes/REDESIGN-FND-04.md) && echo "OK"</automated>
  </verify>
  <acceptance_criteria>
    - `.planning/phases/01-foundations-spikes/spike-results/tus-resumable/RESULTS.md` exists.
    - RESULTS.md contains `Verdict: PASS` OR `Verdict: FAIL`.
    - RESULTS.md scenario matrix has values for all 7 scenarios on both devices (pass/fail/deferred).
    - RESULTS.md includes the critical-config-invariants table with observed values.
    - RESULTS.md references at least 3 screenshot file names that exist on disk.
    - IF verdict is FAIL: `.planning/phases/01-foundations-spikes/REDESIGN-FND-04.md` exists with proposed redesign + cost + Phase 5 impact.
  </acceptance_criteria>
  <done>
    RESULTS.md captures full 7-scenario × 2-device matrix + config invariants table + screenshot references; on FAIL, REDESIGN-FND-04.md is written with hand-rolled chunked-upload fallback path documented.
  </done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| Mobile app ↔ Supabase Storage TUS endpoint | Upload bytes + Bearer token over HTTPS |
| Mobile app ↔ local SQLite (tus_url_storage table) | Resume URLs persisted across sessions |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-06-01 | Spoofing | Bearer token in upload header | mitigate | Token comes from authenticated Supabase session (props.session.access_token); never persisted in SQLite (verified: ListEntry shape only stores metadata + uploadUrl + creationTime, NOT auth headers). |
| T-06-02 | Tampering | Cross-user resume contamination on a shared device (default tus RN fingerprint omits user_id, so two users with same-named/same-size files would inherit each other's PATCH sessions) | mitigate | MITIGATED via custom fingerprint (`['tus-rn', userId, file.name, file.size, endpoint].join('/')`) AND `user_id` column on `tus_url_storage` AND `findUploadsByFingerprint` filtering by `(fingerprint, user_id)`. SqliteUrlStorage constructor requires non-empty `userId`. Resume URL is single-use against Supabase + 24h TTL; per-app SQLite sandbox bounds the leak window further. Hardware Scenario 8 verifies the isolation on-device. |
| T-06-03 | Tampering | SQL injection via fingerprint | mitigate | All SQL queries use parameterized `?` placeholders (verified by acceptance criteria). Fingerprint comes from tus internal generation, not user input. |
| T-06-04 | Information Disclosure | Bearer token logged via console.log(upload.options.headers) | mitigate | Spike screen's debug overlay only renders status / progress / error message — explicitly does NOT print the headers object. SqliteUrlStorage's ListEntry shape does not include headers. |
| T-06-05 | Information Disclosure | Spike screen left in production build | mitigate | File header comment marks it `// SPIKE — ephemeral; remove in Phase 5`. Not wired into App.tsx by Plan 06; the user only edits App.tsx temporarily. Phase 5 cleanup task is documented in RESULTS.md "Implications for Phase 5". |
| T-06-06 | Tampering | x-upsert: true allows re-upload to same path → accidental overwrite | accept | Required by Supabase TUS for resume to work without 409 conflicts. Path collision protection is the caller's responsibility (objectPath should be unique-ish per upload — Phase 5 will use {walkthrough_id}/{media_asset_id}.{ext} pattern). |
| T-06-07 | Denial of Service | Auth failure (401) thrashing retries → battery drain | mitigate | onShouldRetry rejects 401/403; verified by scenario #6 in the hardware matrix. Implementation pattern lifted verbatim from RESEARCH.md §"Critical config invariants". |
| T-06-08 | Tampering | Modifying localDatabase.ts or syncQueue.ts (DO NOT CHANGE violation) | mitigate | Plan 06 only IMPORTS database() from localDatabase.ts; verify command checks `git status` shows both files unchanged. The new tus_url_storage table is added via the existing accessor without schema changes to other tables. |
</threat_model>

<verification>
- `apps/mobile/src/sync/resumableUpload.ts` contains SqliteUrlStorage class, 6 * 1024 * 1024, removeFingerprintOnSuccess: true, findPreviousUploads, 401/403 retry block.
- `apps/mobile/src/features/sync/TusUploadSpikeScreen.tsx` exists with table init on mount, typed-outbox sanity check, progress display, force-kill instructions.
- `.planning/phases/01-foundations-spikes/spike-results/tus-resumable/RESULTS.md` exists with full 7×2 matrix + config-invariants table + verdict.
- At least 3 screenshots saved alongside RESULTS.md.
- `apps/mobile/src/storage/localDatabase.ts` unchanged.
- `apps/mobile/src/sync/syncQueue.ts` unchanged.
- `apps/mobile/App.tsx` unchanged (no committed spike entry point).
- IF FAIL: `REDESIGN-FND-04.md` exists with hand-rolled fallback documented.
</verification>

<success_criteria>
- All 8 scenarios PASS on both iPhone 17 Pro Max + chosen Android device (skipping #4 with rationale acceptable; #8 cross-user isolation is mandatory because the production-bound code persists user-partitioned resume state).
- 6 MiB chunk size confirmed on the wire.
- Force-kill + resume confirmed (progress > 0% on reopen).
- tus_url_storage table empty after success.
- 401/403 don't thrash retries.
- Production-bound `resumableUpload.ts` exists at the path Phase 5 will import.
- DO NOT CHANGE files (localDatabase.ts, syncQueue.ts, App.tsx, CaptureScreen.tsx) untouched.
- IF FAIL: Phase 1 stays open, REDESIGN-FND-04.md captures the redesign decision.
</success_criteria>

<output>
After completion, create `.planning/phases/01-foundations-spikes/01-06-SUMMARY.md` documenting:
- Per-device verdict (iPhone PASS, Android PASS — OR which scenarios failed)
- Observed chunk size on the wire
- Final tus_url_storage row count after success
- Whether scenario #4 (24h resume) was tested or deferred and why
- Whether REDESIGN-FND-04.md was written (and if so, what the proposed fallback is)
- Confirmation that localDatabase.ts, syncQueue.ts, App.tsx are unchanged
- Path to all screenshots and how many were saved per device
- Note for Phase 5: the spike screen file is marked SPIKE and should be deleted during Phase 5 integration
</output>
