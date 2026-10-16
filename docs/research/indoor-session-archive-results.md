# Local session archive: focused execution incomplete

Current status: corrected archive source passes52 focused tests, full web types and scoped lint. The subsequent parent Chromium attempt completed five actual-viewer/XR/level/archive cases plus two camera/motion cases, both commands exit0 in124.949588s. Its strict supervisor remains failed because an adopted running process required bounded cleanup; final live owned count is zero. The independent [actual browser audit summary](indoor-final-integration/session-viewer-browser-actual-independent-audit-summary.json) records the observed outcomes and limits. These are authored browser/IndexedDB/export checks, not phone hardware, positioning accuracy or a30-minute physical trial. Initial failures and older NOT-RUN checkpoints below remain historical.

## Concrete implementation and integration API

Prepared in isolated worktree from `9165430f1ddfe6229d3fb7e74c887052498b5206`, following AGENTS.md, disjoint ownership and the installed Next.js16.2.10 client/browser guide. The original source checkpoint changed only new `session-archive*` leaves, additive shared journal accessors/tests, this report and explicitly authorized dependency/lock entries. The later actual-viewer integration below additionally changes the explicitly delegated panel/viewer and two existing browser harnesses; physical-level semantics remain intact.

`useSessionArchive({scope?: {ownerId,walkthroughId,readOnly}, journal})` opens IndexedDB only in a client effect for a valid writable scope. Its `append(raw, decision)` calls the original in-memory journal, then captures one immutable sanitized serialized attempt through `journal.latestAttempt()`. Failed serialization retains its sequence and gap reason. It never exports the whole8MiB ring on a sensor callback. The current source integration replaces BOTH existing journal append callsites (send and asset events) with this wrapper after the physical-level owner released panel ownership. Scope identity comes from the actual owner/walkthrough; it is not inferred from a plan, pose or anonymous device.

The independent `SessionArchiveControls` leaf offers one existing-label **Save local session** action and metadata-only archived-session selection. The current panel source replaces its prior export button with this leaf, avoiding duplicate actions, and supplies its current in-memory export callback as the explicitly partial fallback. No saved session replays into or restores the live engine. A session created before reload with no closed footer stays incomplete. The hook exposes an explicit `close()` for the caller's terminal recording lifecycle; ordinary unmount flushes what it can and closes the connection without inventing a closed footer. Caller must stop its producers before a terminal close.

The current hook/leaf is wired in the actual panel source, but no executable result is claimed yet. A source checkpoint or report does not complete the overall tracking goal.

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

If archive/output capacity, storage or integrity prevents a complete local archive export, the UI explicitly labels fallback as **current recording recent data only**, rather than presenting the tail as the selected historical recording or a full session. User cancellation of a native file picker does not trigger an unsolicited fallback download. Neither export path uploads data. The two delegated browser journal harnesses now have source adaptations for `.ndjson`/`.ndjson.gz` as well as the old tail JSON; their updated paths have not executed.

## Authored tests prepared, NOT RUN

Prepared tests use real adapter calls against `fake-indexeddb`6.2.5 (Apache-2.0), plus actual React hook/leaf and shared journal code. The exact existing cached package's authentic resolved URL/integrity were copied from Survey's lockfile into the explicit Walkthu devDependency/lock entry. No install, download or npm lock verification ran; that check waits for CPU release.

Cases cover reload/immutable source strings/rejected decisions, metadata owner selection, unclosed interrupted prefix, missing/corrupt chunks, conflicting writers, backpressure/missed-prefix/record limits, quota/denied/blocked/abort failures, capacity without deletion, bounded output collection, streaming sink abort, SSR without IndexedDB, Strict Effects consumer lifecycle, read-only fallback and metadata selection without engine replay.

The30-minute experiment is a logical-time fixture:180,000 authored100Hz packets with changing IDs, timestamps, acceleration/rotation values, unknown acquisition mapping/calibration/frame fields and original decisions. It uses a tiny8-record ring, waits for explicit durable prefixes between bounded batches, checks exact first/last records/counts and that ring evictions create no archive gaps. It is not a wall-clock30-minute run, a background-delivery test, a universal storage/compression-capacity guarantee or physical tracking accuracy evidence. Its runtime and actual byte/export sizes are unmeasured at this checkpoint.

## Next executable work

1. Independent source-only review and correction, preserving this NOT-RUN snapshot.
2. Review the newly integrated actual panel producer, click-time diagnostic and browser reader source. Fresh live engine state remains separate from saved archive selection.
3. On explicit CPU release: offline lock verification, focused journal/store/hook tests, meaningful actual IndexedDB browser capture/reload/export under the existing actual viewer, web/shared typechecks and scoped lint. Record byte counts, timings and every failed outcome. No whole-gate result is inferred here.

## Historical original unexecuted source inventory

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

## Corrected source-only independent clearance

The reviewer cleared corrected source7a428a31 and its11-file inventorya4e2e8e5 after checking lifecycle fixes, sticky failure preservation, explicit scoped deletion/ledger release, exact fake-indexeddb package pin, and immutable active-capture export horizon. This is source clearance only; no adapter tests, typecheck, lint, npm verification, browser, native or hardware execution took place. The audit below pins the earlier report snapshot; this append-only publication changes no reviewed source or execution evidence.

Audit `/tmp/walkthu-indoor-session-archive-source-independent-audit.json`, SHA256 `48fc5088c413ea37230092b981a09af23f2b18ab45b43211fa92728c0defb3fc`, preserved verbatim:

```json
{
  "schema": 1,
  "recorded_utc": "2026-10-16T09:50:20.073765+00:00",
  "status": "source-only-pass; executable package/type/test/browser/actual-viewer validation is still NOT RUN",
  "reviewed_commit": "7a428a31bd49c4fc0259fdd549035e5d2f339e1d",
  "worktree": "/workspace/scratch/indoor-session-archive",
  "source_inventory": {
    "path": "/tmp/walkthu-session-archive-corrected-source.json",
    "sha256": "a4e2e8e5b6324a0b9bd48e5ddfb9b0c513c33708b31143f6b1fab25e1d31296b",
    "files": 11,
    "all_hashes_match": true
  },
  "report_sha256": "474cb34fed21531b96e2fa98a4da43220ca6f4d6948cea7a555c7bcf217b63f4",
  "initial_independent_audit": {
    "path": "/tmp/walkthu-indoor-session-archive-initial-independent-audit.json",
    "sha256": "42e54b6a727f19ee899d5b7f4cede560cad045b2eaa0e191e53ed385aa66a15b",
    "all_three_initial_findings_resolved_in_source": true
  },
  "additional_sticky_failure_finding_resolved": true,
  "source_hashes": [
    {
      "path": "apps/web/package.json",
      "sha256": "d91c1393c7e86142b15d2032de9dda7086d3a6b88a00100909e8a8c2bcc50b40"
    },
    {
      "path": "apps/web/src/components/viewer/indoor-tracking/session-archive-controls.tsx",
      "sha256": "34a50f1a70545a59b63f8f793898f2ee1c050908f0011c562472d354e01b3831"
    },
    {
      "path": "apps/web/src/components/viewer/indoor-tracking/session-archive-export.ts",
      "sha256": "1e6ac20acf92584d92138438b6afbaa920a0f9590c3aea4e3edde268ff7e7824"
    },
    {
      "path": "apps/web/src/components/viewer/indoor-tracking/session-archive-hook.test.tsx",
      "sha256": "cd663bbf4f3d74df1cfff2cff9def4cc3b89f7dee0cc895aaadd4093145cf5fc"
    },
    {
      "path": "apps/web/src/components/viewer/indoor-tracking/session-archive-store.ts",
      "sha256": "89a8a508f1525fbfda4346fc9616577cf2979685ea8ded80a8ecace8c4ce8212"
    },
    {
      "path": "apps/web/src/components/viewer/indoor-tracking/session-archive-writer.ts",
      "sha256": "19c8c8027b19c8860df7a7b90028cdd5bb9ecb410a01087141f477184da5abf2"
    },
    {
      "path": "apps/web/src/components/viewer/indoor-tracking/session-archive.test.ts",
      "sha256": "05f66f2029ce70c7ebe5d1252b9399e8706c03e4f509382b55e2c16ac70b8437"
    },
    {
      "path": "apps/web/src/components/viewer/indoor-tracking/session-archive.ts",
      "sha256": "364cb5d5397599d49e42cea3c4580130285f4aa3dd15685e0d4ea808c022979f"
    },
    {
      "path": "package-lock.json",
      "sha256": "1ac8007cf530256feee11fbc9d3a02957e95467aea6ceca77054b98a0bedef77"
    },
    {
      "path": "packages/shared/src/indoor/journal.test.ts",
      "sha256": "e73b8742aee96a558303412ef8a510e4871e758c43b1d8e319bc18f4b32afff4"
    },
    {
      "path": "packages/shared/src/indoor/journal.ts",
      "sha256": "f302a6e662ce593360b7b40bfd125314c461a41a2aad3d74aa86e01248dd86fe"
    }
  ],
  "reviewed_guards": [
    "Real IndexedDB adapter opens only in client effect with valid writable owner/walkthrough scope; denied capability getter becomes rejected store promise",
    "Owner/walkthrough/session key plus writer token, next chunk index/sequence CAS and immutable chunk insert bind one recording prefix",
    "Shared sessions/chunks/budget readwrite transaction atomically reserves16session/256MiB logical serialized payload capacity across connections; no autoeviction",
    "Explicit user-confirmed deletion is scoped to selected saved key, forbidden for current/readOnly hook scope and atomically removes only that chunk range/metadata/releases its quota; other active tab is warned",
    "Bounded300000attempts/256KiBrecordandchunk/64entries/2MiB512entryqueue/onecoalescedgap/oneinflightchunk/fourflushwaiters",
    "Raw sanitized record strings and exact source clock/frame/unknown/rejected decision fields exported without reinterpretation; no extra raw getters/toJSON or JSON-snapshot invocation added",
    "Shared append API and old drop semantics retain all original source lines; latestAttempt adds O1 copy of primitive fields/string; ring eviction is not a new archive gap",
    "Backpressure/missed append/serialization/oversize record become explicit gap entries; failed queue suffix/open interruption cannot receive a whole-session completeness claim",
    "SHA256/UTF8 length/chunk index/sequence/framing/final aggregate counts checked before footer; malformed/missing/corrupt archive export fails",
    "AbortSignal is checked through metadata/chunk/digest/reader/compression/sink-write/close/finaldownload paths; hook teardown owns abort, stale UI/fallback callbacks guarded, late picker sink is aborted",
    "ArchiveClosed describes captured durable prefix only; wholeSessionComplete alwaysfalse/source suffix unknown; late postclose offer marks interrupted without replacing earlier primaryfailure",
    "Native streaming file sink or optional native gzip32MiB/slabcollector; plain16MiB fallback;64KiBslabs bound tiny-output part metadata; no whole raw archive join",
    "Strict Effects replay retains inert writer/connection until real teardown; late old connection callbacks cannot load old metadata into new runtime; saved selection never restores engine/live pose",
    "Exactly fake-indexeddb6.2.5 dev dependency +two lock locations added; copied resolvedURL/integrity match Survey cachedlock; no unrelated package/lock changes",
    "Panel/viewer/physical level/page-link/provider/Supabase/phone lab/QR files untouched"
  ],
  "findings": [],
  "commands_scope": [
    "Read-only git status/log/show/diff and rg/sed/cat source inspection",
    "python3 /tmp/audit_session_archive_source.py: source/inventory hash and JSON/package/diff consistency only"
  ],
  "not_executed": [
    "tests or test runner, including fake-indexeddb/React/shared authored cases",
    "typecheck/lint/build/compiler/preprocessor",
    "npm/package install/offline lock verification/registry download",
    "browser/real IndexedDB adapter/capture/reload/export",
    "archive/compression/native file sink runtime or30minute retention experiment",
    "sensor/image/IMU/pose/reference/customer data, Supabase/lab/QR access"
  ],
  "limits": [
    "No executed correctness or performance result is claimed; pending authored tests include a logical180000event100Hz fixture, not measured30minute recording/background delivery/hardware evidence.",
    "Actual IDB transaction persistence, quota/blocked policies, StrictMode hooks and browser async export cancellation still need independent executable verification after parent CPU release.",
    "A native operation already started cannot be retroactively undone with certainty; source attempts abort/discards stale results and never claims native cancellation success.",
    "Payload256MiB excludes IDB/disk/metadata overhead; browser quota and runtime codec/Blob allocations remain platform-dependent.",
    "Package source hash consistency and copied cached-lock identity are not npm lock/install validation or authenticated tarball acquisition.",
    "Exact final inventory excludes audit itself/report to avoid cycles; report hash is separately pinned above.",
    "Actual viewer wiring of BOTH journal append sites and single export action remains parent-owned future work after hotspot release; no saved archive restores physical pose or qualification."
  ],
  "active_capture_export_invariant": {
    "flush": "Captures offered sequence once; waiter resolves durableThrough>=target and never retargets to future offers.",
    "export_snapshot": "Reads one metadata clone after flush and loops exactly that immutable meta.chunks range; later commits add indices beyond it.",
    "checks": "Every chunk first/last/framing/hash and final lastSequence/bytes/raw/gaps must match that captured metadata prefix.",
    "concurrent_mutations": "Live offers remain permitted. Explicit delete during export causes missing segment/error/abort, not a success footer; no automatic eviction.",
    "claim_limit": "Snapshot is the committed prefix at metadata read, which may include additional already-committed offers beyond flush target; future source suffix always unknown, never whole-session-complete.",
    "execution": "Static source review only; concurrency not executed."
  }
}
```


## Actual viewer source integration: NOT RUN

The parent explicitly delegated panel/viewer writes after the physical-level owner released them. This worktree retains the physical-level product commits `db55a13`, `eb1a8a0`, `fb116cd`, `6a63465` as dependency cherry-picks. Those changes are not a new archive implementation and are already separately owned/integrated by the parent. The actual viewer supplies its real `initialData.owner_id`/walkthrough ID and read-only mode; changing that scope/mode remounts a fresh tracking panel rather than attaching saved data to an old engine. Temporary inactive tabs do not manufacture a new archive scope.

The two real journal append sites now call the stable archive producer. The existing **Save local session** action remains the only current recording export action; metadata-only prior-session selection and explicit confirmed deletion do not restore live pose. The legacy fallback adds an explicit recent-ring-tail/wholeSessionComplete:false label. Provider, physical-level, registration, page-link and source qualification equations are unchanged.

At export click, before the first await or native picker request, the hook captures journal attempt watermark M and invokes the actual panel's `engine.snapshot(queryAtSessionMs)` directly. The small separate diagnostic contains `{observedThroughSequence:M,queryAtSessionMs,snapshot}`, sanitized with the journal's no-getters/depth/node safeguards and a16KiB limit. Callback failure/invalid or oversized metadata becomes an explicit diagnostic reason and does not erase the source records. `flushThrough(M)` requires that observed attempt range be durably acknowledged before reading the export. A later metadata snapshot can include N>=M; the captured snapshot is never described as the state at N/EOF. Footer coverage distinguishes absent/outside/gapped/contiguous-through-observation; whole-session completion stays false and future suffix unknown. Scope teardown also aborts this export and guards any callback/fallback/download.

The new bounded fixture reader detects gzip magic, accepts the old minified or pretty JSON tail as explicitly partial, and validates NDJSON source sequence/counts/terminal footer plus the actual diagnostic's session, query time and contiguous prefix. It has32MiB input,16MiB expanded fixture,30,000-row,256KiB row and bounded JSON structure limits; these audit fixture bounds are separate from the product archive's larger disk/streaming bounds. It does not reconstruct an engine snapshot. For N>M it returns compatibility events only through M and explicit `{archiveThrough:N,diagnosticThrough:M,excludedLaterRows:N-M}` metadata. A gap within M or unavailable actual diagnostic fails the fixture audit. Every returned file remains partial with respect to unknown future session suffix, even when the diagnostic prefix is complete.

Both delegated Chromium harnesses retain their existing4scenario/first-fix/second-fix/cancel/loss/no-error assertions. They now require the archive format, preventing a recent-tail fallback from passing as archive proof. Their init scripts disable `showSaveFilePicker` to exercise the Blob/native-gzip download capability only; native picker dialogs are not covered. Fixture filenames can retain their historic `.json` names externally while the parser uses content magic. No updated browser run has occurred. Earlier saved browser results apply to older source only.

Additional authored cases are prepared for the actual panel's asset+user producer and one export action, exact click diagnostic, synchronous callback-before-picker order, oversized diagnostic while preserving records, M/N prefix separation, compressed/plain/pretty legacy parsing, malformed/truncated/gapped diagnostics and expansion/row bounds. None has executed. The historical source-only archive audits above do not cover these new integration/diagnostic/reader edits; a new source review is required.

Current validation: source reads, explicitly scoped edits and `git diff --check` only. Tests, typechecks, lint, npm/offline lock verification, compression, IndexedDB runtime, native file sink, actual Chromium and30-minute logical fixture remain **NOT RUN**, held during the parent's exclusive native build. No runtime success or browser persistence guarantee is implied.


## Viewer integration source review and additional browser coverage

Independent source-only review of immutable `f54a4688dce970e3b0c863113baedb4fd743f3a3` verified19Git source hashes, both producer paths, stable callback identity, synchronous actual M/query/snapshot capture, fixed export horizon and strict current-snapshot reader. Its artifact is `/tmp/walkthu-indoor-session-archive-viewer-source-independent-audit.json`, SHA256 `7ae00a3f2d8ddd6bf7a82e630d534e01aac5468cb8c3194792c1c985a547725b`. A draft repeated-asset concern was retracted after the reviewer confirmed the existing `useCallback([journal,writer])`; no source change was needed. That ACK is structural source review only and contains no test/type/package/browser/runtime execution.

The following separate source follow-up retains the four existing runtime scenarios and adds a fifth mobile-sized Chromium scenario. It uses the real Link/Sheet level UI to create and reuse one named level on two browsed sheets, checks that those actions emit no physical fix, then requires one explicit map tap with the selected level. Reload checks actual persisted names/bindings, fresh live engine state, metadata-only prior-session selection, real saved archive export, foreign owner/walkthrough metadata exclusion, and no archive open in read-only UI. Two bounded authored foreign metadata rows are created only inside the isolated browser context; no customer records or traces are used. The read-only capability counter observes calls to the real IndexedDB open method without replacing transaction behavior.

Saved-session export has no contemporaneous engine instance, so the reader's new explicit `{requireDiagnostic:false}` historical mode returns `snapshot:null`, all saved source events plus explicit gap metadata and unknown suffix. The default current-session mode remains strict about the actual click-time diagnostic and refuses gaps through M. Historical mode does not manufacture a snapshot or restore source position. The fifth scenario has not executed, and no retained older four-scenario result proves it. All source/runtime limits from this report still apply; execution remains held.


## Initial focused execution: incomplete, failures retained

The parent released a single cumulative300-second focused lease. The source-only cache bind used authentic existing fake-indexeddb6.2.5 files, with a complete file hash inventory in the external receipt. Only isolated worktree symlinks were created; no root/Survey cache was modified. The exact offline command was `npm install --package-lock-only --offline --ignore-scripts --no-audit --no-fund`. It exited0 in4.940818s, but npm normalized149unrelated optional-libc metadata lines. Both normalized lock bytes and the patch were saved externally, and the intended original lock was restored byte-for-byte before postchecks. No unrelated lock changes are committed. Offline resolution is not a new registry/tarball authentication claim.

The three immutable external phase receipts share the original deadline; the second/third phases did not receive a reset. The final phase ended at289.757606cumulative seconds, before300s. None is a final all-checks pass:

| External attempt | Actual stage | Result | Wall seconds | Log SHA256 |
| --- | --- | --- | ---: | --- |
| `59c428c7-5186-4e0b-8940-baa35de86f01` | Offline lock | exit0, normalization retained/restored |4.940818| `4c2a0edc189edd72682ff8adda87e72f27972256071a3d6d6047b99e6aa11b40` |
| same | Shared journal tests |14/14pass |2.340688| `77f5d6c1ee020ba62021ae245001c552fffab36dec363f031eb399352783a59d` |
| same | Four archive test files |35pass/2fail, exit1 |45.305964| `298cc5574d6cd7284ef83cb58ac9028485dcd7d5cccb860655129667f542ad17` |
| `a0b23d6f-4c90-44d0-9836-7688da3e11a9` | Corrected archive tests |37/37pass |44.577662| `6ae11903801a02ae4c486012cdc31b63d58f7e1efe158ba33c8279044624d865` |
| same | Shared types |exit0 |10.403567| `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |
| same | Full web types |8errors, exit2 |72.981573| `d541ad966aa2cc1ece37b056f2644dcc6a367650a16ef922724bed6613de2bed` |
| `398811ec-6236-452a-a64b-be0c7f5b3d79` | Scoped lint after type source corrections |7errors, exit1 |15.765815| `6e6e41ea95934d457f3c8227ab4e8a92e4bd88735da593a194d312d0830f61bc` |

Receipts/logs are under `/workspace/scratch/session-archive-focused-checks/<attempt>/`. Raw fixture records and failed assertion payloads stay external. Receipts preserve exact commands, source pre/post hashes, cache identity, exit/timing data and previous-phase linkage. The original initial35/37outcome remains a failure. The helper's default parameter had replaced explicitundefined with a normal authored record; the fixture now directly appendsundefined. The deletion API now rejects through its declared Promise rather than throwing synchronously outside `.rejects`. No assertion was removed. Both initial and corrected runs passed the180,000-event logical30-minute/100Hz fixture: exact stored/emitted180,000records, zero gaps, original first/last strings, tiny-ring179,992evictions without archive gaps and logical payload below256MiB were checked. Exact payload byte count, compressed30-minute export size, realtime/background capacity and physical accuracy were not measured.

Actual full-web type failures exposed the native CompressionStream BufferSource variance, five TestingLibrary unsupported `exact` options, an ES2017-incompatible BigInt literal and a possiblyundefined descriptor value. Source fixes in `69a9bedb79623bc89af526c543229ea038d94620` retain exact clock values and assertions, narrow query time strictly, and copy one bounded byte chunk into the native compressor's ArrayBuffer-backed input. These fixes did not receive a passing full type result within the first lease.

The subsequent scoped lint failure identified render-time writer nonce generation, a memoized mutable resource object, synchronous effect state publication and the test's render-time external-handle assignment. They were not disabled or mislabeled passing. The next source-only controller correction below is a separately frozen snapshot and cannot borrow the old37-test result.

## Corrected imperative archive resource: final checks pending

`SessionArchiveRuntime` is an opaque resource with an inert constructor: it only records the scoped key during render. Writer token creation, IndexedDB capability access and writer attachment occur in its client-effect `activate()`. One retained instance owns the writer/store, monotonic lifecycle generation and export AbortController. A Strict Effects cleanup schedules retirement in a microtask; a same-instance second activation cancels that retirement by generation, while true teardown flushes/closes without a whole-session footer. Old async completions and controller-finally paths cannot clear a later export owner.

The React hook exposes only stable producer forwarding and owner-tagged state. Initial status publication is queued asynchronously; polls/list/delete/export results are admitted only for the current resource generation. Changing owner/walkthrough/readOnly immediately hides old status/list entries. The actual panel still has both producer sites and one export action; its export callback still observes M and actual engine/query before any await. The test's imperative handle is now published in an effect. Added assertions require SSR to generate no writer token, unrelated real-panel rerender to add no extra asset event, and an actual platform CompressionStream roundtrip of bounded authored bytes through the new BufferSource bridge. Compression is offered only when both native CompressionStream and TransformStream are present.

This controller snapshot, new codec control and corrected types/lint are not yet executed. Parent owns CPU scheduling; the next separately authorized final focused phase must run all archive cases (now38), the unchanged14journal tests, full web types and scoped lint before actual Chromium5+2cases. Source-only audits and prior37passes are not a substitute for that phase. No phone walk, source install, upload, production merge or lab/QR change is involved.


## Final corrected-source focused execution: PASS, browser separate

The parent explicitly authorized a separate180-second phase after source-only controller ACK. This does not reset or erase the failed original300-second lease. Immutable executed source was `ada219ead4bada2c6cbca88570f362883c6910df`, with20-file inventory `/tmp/walkthu-session-archive-controller-source-freeze.json`, SHA256 `e85b3d623f11520dfd305093c4d91eb004e481df6f02d9660aae40b20ee9d6a9`. Independent source-only controller audit SHA256 `25617f76a043c481b60f2ec569fa7c7b58d55ef7b4cb55d52b87f32976b4728e` adds no test execution of its own.

Actual phase `/workspace/scratch/session-archive-focused-checks/1a3caa15-8a71-46dd-a59f-9e68fc63cbe5` completed in134.146991s/180. All seven stages exited0:14journal tests (3.752918s),38archive tests across4files (39.288286s), full web types (78.159413s), scoped lint (12.369820s), and three Node syntax checks (0.122517/0.172583/0.119530s). Source20hashes matched before/after, and final `/proc` process-group scan found zero live owned children. No npm or unchanged shared typecheck was repeated; the earlier actual shared typecheck remains applicable to unchanged shared source. The native Node gzip bridge control passed; this is not Chromium/Safari codec or native picker proof.

The durable sanitized aggregate `docs/research/indoor-session-archive-focused-results.json` contains exact commands, stage/log hashes, receipts, historical failures and source pre/post inventories, without raw event data. The30-minute logical fixture passed again with the stated small authored packet shape and limits; it is not a realtime30-minute/hardware/background guarantee. Actual payload/export byte sizes remain unmeasured beyond the asserted<256MiB logical payload bound.

Parent integrated the source and is now running the separate real Chromium5runtime/level/archive +2camera/motion scenarios under its own bounded supervisor. Those results remain pending. There is no actual browser success, phone accuracy, universal disk quota, complete-session, native file picker or production deployment claim in this focused result. Source/report additions after the run are publication only; they do not change executed product code or imply another test run.


## Independent focused evidence audit and parent browser handoff

Independent read-only actual focused-evidence audit verified the final receipt/aggregate,20immutable executed source hashes,14+38actual test stdout counts across5files, successful full web types/scoped lint/three syntax stages,134.146991344s overall (133.985067100s summed stages), and recorded zero live owned process groups. Artifact `/tmp/walkthu-indoor-session-archive-focused-actual-independent-audit.json` SHA256 `bcc31c402f2fcb1a70dbda9bd395e69e8e469f588377ff8b1b30102a0dbe6963`. The auditor did not rerun tests/types/browser or read failed raw assertion payloads. It verified preservation of the original failed300-second lease,35/37initial outcome,8type errors,7lint errors and normalized lock artifacts. This audit is evidence consistency, not independent test execution or physical qualification.

After that focused handoff the parent reported both real Chromium commands exited0 (five runtime/level/archive cases and two camera/motion cases,124.949588s). The parent supervisor itself exited1 because an adopted live process remained after the leader stopped; its explicit cleanup took0.541s and left zero live processes. The original flag remains retained. This is a parent-reported command outcome with a retained supervisor failure, not a whole-browser-supervisor pass and not an independent audit result from this agent. The parent owns the raw external browser artifacts and independent result review; no raw journals or coordinates are copied here. Product source ownership was released to the parent with no additional product edits.
