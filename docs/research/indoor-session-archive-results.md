# Local session archive: source checkpoint, not executed

Status: SOURCE IMPLEMENTATION ONLY. No test, typecheck, lint, package-manager verification, browser, native build or hardware check has run for this checkpoint. The parent full integration gate owns execution. This report is not a durable-recording success or30-minute retention claim.

## Concrete implementation and integration API

Prepared in isolated worktree from `9165430f1ddfe6229d3fb7e74c887052498b5206`, following AGENTS.md, disjoint ownership and the installed Next.js16.2.10 client/browser guide. Only new `session-archive*` leaves, additive shared journal accessors/tests, this report, and explicitly authorized dependency/lock entries change. Existing panel/viewer/page-link sources remain untouched.

`useSessionArchive({scope?: {ownerId,walkthroughId,readOnly}, journal})` opens IndexedDB only in a client effect for a valid writable scope. Its `append(raw, decision)` calls the original in-memory journal, then captures one immutable sanitized serialized attempt through `journal.latestAttempt()`. Failed serialization retains its sequence and gap reason. It never exports the whole8MiB ring on a sensor callback. Root must replace BOTH existing journal append callsites (send and asset events) with this wrapper after the physical-level owner releases panel ownership. Scope identity comes from the actual owner/walkthrough; it is not inferred from a plan, pose or anonymous device.

The independent `SessionArchiveControls` leaf offers one existing-label **Save local session** action and metadata-only archived-session selection. Root integration must replace the prior export button, avoiding duplicate actions, and pass its current in-memory export callback as fallback. No saved session replays into or restores the live engine. A session created before reload with no closed footer stays incomplete. The hook exposes an explicit `close()` for the caller's terminal recording lifecycle; ordinary unmount flushes what it can and closes the connection without inventing a closed footer. Caller must stop its producers before a terminal close.

This checkpoint is ready for source review and future panel integration. The hook/leaf is not yet wired into the actual panel; a report or this source checkpoint does not complete the overall tracking goal.

## Bounds and failure semantics

The real IndexedDB adapter stores immutable chunks, session metadata and a shared origin byte/session ledger atomically. Exact owner/walkthrough/session keys isolate selection; each fresh recording has one writer token, and concurrent/reopened ingestion of the same session conflicts. Existing sessions are never silently deleted or overwritten.

- Origin:16 sessions and256MiB logical serialized chunk payload, across all owners/walkthroughs. Browser quota and actual disk/metadata overhead are unknown; real quota failure remains explicit.
- Session:300,000 append attempts. Record256KiB, chunk256KiB/64 entries, queue2MiB/512 entries, plus one coalesced pending gap and one in-flight chunk. Async batching has a200ms target, not a real-time guarantee.
- Transactions/open requests:5-second bounded wait, with blocked, denied, aborted, quota, conflict, interrupted, unsupported, capacity and failed states. A failed writer keeps only its acknowledged prefix and cannot close successfully.
- Queue pressure/missed producer attempts/serialization/large archive records create explicit bounded gap entries. The final exported footer distinguishes raw gapped coverage from a contiguous durable prefix.
- In-memory ring evictions are NOT archive gaps after an append was captured. Pending suffix after a crash is unknown, never silently complete; absence of a durable closed footer prevents whole-session completion.

Every chunk includes a SHA256 checksum. Export verifies index/sequence/bytes/checksum and final counts. Missing or corrupt segments abort export before any success footer. Export emits the original sanitized JSON record strings, preserving decisions, rejected events, exact source-clock strings and null frame/calibration/provenance fields. It does not reinterpret sensors or claim native/metric qualification.

## Local export and memory

NDJSON streams one bounded chunk at a time. A capability-gated native file sink receives streamed bytes and aborts on error. Browsers without that sink, including typical iOS Safari configurations, can use native `CompressionStream("gzip")` into a bounded32MiB compressed Blob collector. The collector coalesces tiny outputs into64KiB slabs so output-part metadata is bounded. No whole raw archive is accumulated in memory. Without compression, a16MiB plain collector is available. Codec/platform memory and Blob copy behavior remain browser-dependent.

If archive/output capacity, storage or integrity prevents a complete local archive export, the UI explicitly labels fallback as **current recording recent data only**, rather than presenting the tail as the selected historical recording or a full session. User cancellation of a native file picker does not trigger an unsolicited fallback download. Neither export path uploads data. Root's existing browser journal harness must be adapted to read `.ndjson`/`.ndjson.gz` as well as the old tail JSON after integration.

## Authored tests prepared, NOT RUN

Prepared tests use real adapter calls against `fake-indexeddb`6.2.5 (Apache-2.0), plus actual React hook/leaf and shared journal code. The exact existing cached package's authentic resolved URL/integrity were copied from Survey's lockfile into the explicit Walkthu devDependency/lock entry. No install, download or npm lock verification ran; that check waits for CPU release.

Cases cover reload/immutable source strings/rejected decisions, metadata owner selection, unclosed interrupted prefix, missing/corrupt chunks, conflicting writers, backpressure/missed-prefix/record limits, quota/denied/blocked/abort failures, capacity without deletion, bounded output collection, streaming sink abort, SSR without IndexedDB, Strict Effects consumer lifecycle, read-only fallback and metadata selection without engine replay.

The30-minute experiment is a logical-time fixture:180,000 authored100Hz packets with changing IDs, timestamps, acceleration/rotation values, unknown acquisition mapping/calibration/frame fields and original decisions. It uses a tiny8-record ring, waits for explicit durable prefixes between bounded batches, checks exact first/last records/counts and that ring evictions create no archive gaps. It is not a wall-clock30-minute run, a background-delivery test, a universal storage/compression-capacity guarantee or physical tracking accuracy evidence. Its runtime and actual byte/export sizes are unmeasured at this checkpoint.

## Next executable work

1. Independent source-only review and correction, preserving this NOT-RUN snapshot.
2. After the current owner releases panel/viewer ownership, integrate the append wrapper and replace the single export action while retaining physical-level/catalog changes. Fresh live engine state must remain separate from saved archive selection.
3. On explicit CPU release: offline lock verification, focused journal/store/hook tests, meaningful actual IndexedDB browser capture/reload/export under the existing actual viewer, web/shared typechecks and scoped lint. Record byte counts, timings and every failed outcome. No whole-gate result is inferred here.

## Unexecuted source inventory

```json
[
  {
    "path": "apps/web/package.json",
    "sha256": "d91c1393c7e86142b15d2032de9dda7086d3a6b88a00100909e8a8c2bcc50b40",
    "bytes": 2934
  },
  {
    "path": "apps/web/src/components/viewer/indoor-tracking/session-archive-controls.tsx",
    "sha256": "07be0236dbce146e5dc6357101a27d59e3b450f627690d93b3939d76b1617a91",
    "bytes": 1526
  },
  {
    "path": "apps/web/src/components/viewer/indoor-tracking/session-archive-export.ts",
    "sha256": "ad74f0864f5f05da5131a97caf2dbd21389460dead64d7b376eff52230122be2",
    "bytes": 4089
  },
  {
    "path": "apps/web/src/components/viewer/indoor-tracking/session-archive-hook.test.tsx",
    "sha256": "3352bcb66996b0650dc23fdeba206381b79bd129863ad0eb2bba98171d8cac84",
    "bytes": 4205
  },
  {
    "path": "apps/web/src/components/viewer/indoor-tracking/session-archive-store.ts",
    "sha256": "09cf08646e532507ce57247b8cf0e5081124fcbdd756bb8a1b4f1a7210f573f1",
    "bytes": 10044
  },
  {
    "path": "apps/web/src/components/viewer/indoor-tracking/session-archive-writer.ts",
    "sha256": "7455549c73e57ff9ef3987db78cc21bb99f21f77dbad28f0256bc4667a5e1b09",
    "bytes": 10049
  },
  {
    "path": "apps/web/src/components/viewer/indoor-tracking/session-archive.test.ts",
    "sha256": "f6b0e251ce045fbe36dcbfc5097d1853e22cdb860755d8ec4a82dbddb0cd45d0",
    "bytes": 10903
  },
  {
    "path": "apps/web/src/components/viewer/indoor-tracking/session-archive.ts",
    "sha256": "080b46e9bb3ee136abcd85fcf03de7a35e5943672c3276b8e825f368fbca3e9a",
    "bytes": 4121
  },
  {
    "path": "package-lock.json",
    "sha256": "1ac8007cf530256feee11fbc9d3a02957e95467aea6ceca77054b98a0bedef77",
    "bytes": 684740
  },
  {
    "path": "packages/shared/src/indoor/journal.test.ts",
    "sha256": "e73b8742aee96a558303412ef8a510e4871e758c43b1d8e319bc18f4b32afff4",
    "bytes": 11244
  },
  {
    "path": "packages/shared/src/indoor/journal.ts",
    "sha256": "f302a6e662ce593360b7b40bfd125314c461a41a2aad3d74aa86e01248dd86fe",
    "bytes": 10823
  }
]
```

## Source-review amendment after880a7db (still NOT RUN)

The independent source-only review of immutable checkpoint880a7db found three concrete lifecycle issues before execution: export could outlive scope/logout teardown, a closed writer could ignore later journal attempts while claiming whole-session completion, and a throwing `indexedDB` capability getter could bypass hook error handling. Initial audit `/tmp/walkthu-indoor-session-archive-initial-independent-audit.json`, SHA256 `42e54b6a727f19ee899d5b7f4cede560cad045b2eaa0e191e53ed385aa66a15b`, remains historical evidence of those findings.

The amended source threads an AbortSignal through source reads, digest/chunk iteration, bounded compression collection, file writes/close and final download. Hook teardown aborts its owned export; a late granted picker/writable is aborted instead of writing. Async success/fallback UI callbacks require the same active owner. A native operation already initiated cannot be retroactively undone with certainty; cancellation discards later results and attempts native sink abort, without claiming native cancellation success.

The exported footer now explicitly describes a **captured durable prefix**. `wholeSessionComplete` is always false and `sourceSuffixCoverage` stays unknown, including a closed archive. `capturedPrefixComplete` means no observed gaps within the acknowledged range, not all physical sensor callbacks or all future journal attempts. A producer arriving after writer close changes the writer state to interrupted. Closed/archive metadata does not restore live poses or qualify whole-session acquisition completeness. This narrows the earlier checkpoint's footer wording and completion expectation; no source data is invented.

Capability lookup itself is guarded, so an IndexedDB SecurityError becomes denied archive/tail-fallback state. Additional prepared controls cover throwing capability getters, late picker grants/cancelled metadata reads, producer-after-close and scoped deletion.

At the owner's request, the amended metadata UI includes explicit user-managed deletion of a selected saved recording, using a browser confirmation, never the active current recording. The same exact owner/walkthrough/session key is used; read-only/invalid scopes cannot delete. One atomic transaction removes that archive's chunk range and metadata and releases its logical origin budget/session slot. No automatic eviction or other-owner/session deletion is introduced. An unfinished recording in another tab can fail after explicit deletion, which the confirmation states.

No test/lint/typecheck/browser/install/npm verification has run on this amendment. The original source inventory above is the880a7db historical snapshot; a new frozen source inventory follows in the review handoff. Actual panel wiring remains pending the physical-level owner's release and retains one existing **Save local session** action.

The amended stopped-writer path also preserves an earlier sticky quota/denied/conflict/abort failure (`failure ??= interrupted`), rather than overwriting its cause on a late callback. Prepared failure controls now assert that primary reason survives. A prepared actual-hook control also changes to read-only while its picker is pending, grants the old writable late, and expects abort without download, writes or fallback under the new owner. All remain unexecuted at this source stage.
