# Native auxiliary journal integration

The actual native OriginalFlow session now forwards validated magnetic/pressure
batches through a separate optional auxiliary channel into the current viewer
journal. The existing VIO pose protocol, pull grant, eligibility, and loss rules
are unchanged. Native API, Kotlin, assets, APKs, cloud lab and QR are unchanged.

`IndoorCaptureSession` reports only a checked current controller status admission;
the consumer never adopts a native epoch from a first auxiliary batch. The mounted
capture identity, generation, accepted native epoch, request and registration scope
bind the optional source. Close/reset/unmount and owner changes retire it. Raw ns,
receipt ns, ordinals, registration IDs, units, shared-source correlations, requested
periods, accuracy enums and reported losses remain immutable data. No identifying
vendor payload is added. Vendor fields/getters are rejected before native wire
serialization.

`walkthu-native-auxiliary/v1` has separate request-addressed credit/sequence and
1000ms expiration checked in each receiver's own monotone realm. It retains at most
one grant, buffers no callbacks, caps a whole encoded packet at 128KiB, and exposes
independent dropped/failed/unknown accounting. Stale requests cannot change the
replacement's counters. Malformed data, missing credits, clock rollback, sink errors
and late callbacks do not consume a pose pull or invoke VIO loss. A synchronous
optional sink exception is contained before the controller's independent auxiliary
ACK. An ACK is neither backend consumption nor archive durability.

Native measurements and native JS receipt envelopes remain nested once in each raw
journal batch. The optional callback is atomic per transport batch. All derived core
events and their actual indexed decisions are retained in `derivedDecisions`; the
legacy journal decision slot is explicitly `first-derived-decision-only`, never a
summary decision for the batch. A failed append cannot leave child records without
their raw envelope. If core acceptance throws, no missing decision is invented; the
auxiliary failure/unknown counters record that the batch was not captured, while
VIO remains active. The web batch adds `webReceiptSessionMs`; its raw source ns stays a
string, but both mapped session time and mapping error stay null. Native mapping is
never copied into a browser session mapping. hPa becomes Pa for the existing scalar
pressure event; magnetic uT becomes T only in raw candidate metadata. Unmapped
pressure does not create a core relative-height baseline, even with a location fix.
No pose, floor, height, heading, covariance or calibrated acquisition error is
asserted. Existing storage limits and completeness/unknown-suffix rules still apply.

The panel change is one optional auxiliary callback to its existing engine/journal
append boundary. Real panel tests retain the same request and raw journal ingress
through Link entry, linked-sheet browsing and exit, without a stop, pose or map fix.
Read-only/navigation/background/retirement fences remain mandatory. No archive
writer/store/hook implementation is changed.

The browser-facing structural DTO is checked against the actual controller API and
through actual controller/component tests. It imports no mobile implementation into
the ES2017 browser type graph. The portable wire codec requires no TextEncoder
polyfill. Mobile runtime imports point directly into the new experiment folder;
one explicit Metro watch root covers it. The web protocol re-exports this same
codec instead of introducing a mobile runtime dependency on the web source tree.

Before the atomic journal correction, authored legal32 sample batches demonstrated
capacity amplification: pressure32 had a117,923B transport packet but32 appends
and3,790,339B of journal records; mixed32 had a103,938B packet,16 appends and
1,671,395B of journal records. These are authored source-aligned DTOs, not Android
measurements or throughput estimates. The correction keeps a single raw envelope
and all per-derived actual decisions in one record. Raw/native/result data within
that envelope remain unchanged; the unpublished journal envelope is version2.

Atomic result on the same authored DTOs: pressure32 retains one140,985B record
with32 actual decisions; mixed32 retains one115,592B record with16 decisions;
magnetic32 retains one90,847B record with its explicit unknown magnetic-status
decision. Core acceptance means raw observation storage, not mapped pressure or
physical authority: both pressureHint and localPose remain null.

Actual validation so far:

- Initial standalone controls: 22/24 fixture failure, then 24 pass with a scoped
  TypeScript narrowing failure, then all24/types pass. All original failures are
  retained. Aggregate post-receipt lower bounds88.627693s/120; no owned processes.
- Initial integration: 134 tests and scoped types pass76.560251s/240. This initial
  guard map covered TS but omitted TSX; its scope is historical and explicit.
- Hardened integration: 138 tests, scoped mobile types, web ES2017 types and scoped
  web lint pass220.178371s/240 with TSX guarded.
- Pre-atomic portable integration: 155 tests, scoped mobile types, web ES2017 types and
  scoped web lint pass163.113298s/360. Includes actual controller/React component,
  injection-script→web provider→real core/journal, privacy/overflow/clock/owner,
  separate credits, optional sink, TextEncoder absence and Link browsing controls.
  Fixtures and native rendering/transport seams are authored, not phone samples.

- Atomic attempt1:160/161 pass, with one existing native auxiliary ACK test
  failing after9.769s. Vitest JSON retained only STACK_TRACE_ERROR; the cause is
  not established. Whole90.669378s, strict cleanup. No timeout was widened.
- Unchanged assertion rerun:all161 pass, then scoped types reject readonly
  mutations in the newly authored maximum-size fixture;99.054193s, strict cleanup.
  The fixture was changed to immutable construction with identical values.
- Final atomic integration:all162 tests, scoped mobile types, ES2017 browser types
  and scoped lint pass125.493209s/360. Includes real mixed accepted/rejected core
  decision preservation, one append per32-sample batch, byte bound, core exception
  and sink failure/no-VIO-retirement controls. Source guards held, OOM deltas zero,
  owned/process-group scans empty. Lint emitted its existing missing-pages warning
  because this scoped command ran from the checkout root, with exit0.

Every failed and successful attempt remains recorded separately. The independent
integration check attempts have individual bounds; their history is not reset or
presented as one all-pass attempt. No cumulative timing or speed qualification is
claimed.

All executed stages used Node22, one worker/CPU1,384MiB Node heap, a best-effort
0.5s resource watch and verified Linux subreaper cleanup. The conservative shared
memory guard is anon+shmem+kernel plus heap projection/safety; memory.current
(including reclaimable cache) is retained separately. This is no OS reservation or
quiet-host timing claim. Fresh OOM deltas were zero and owned/group scans empty.

Metro proof is now terminal: actual config/default load2.223111s/30, narrow
Android Metro.runBuild17.032686s/120 and whole21.712628s/180 passed. The map
contains19 actual sources, with all5 required source contents matching frozen
files. Bundle SHA256 `be517be1035d4d8767095c9d6cea96835ee287392c451a40b6e28a005a218768`.
The reporter did not supply transform-progress callbacks; its retained zero
counters are not the source denominator. Source guards held, fresh OOM deltas
zero, all owned processes/groups absent. Installed Expo/Metro/RN versions and
package hashes, config/default checks and all mapped physical source hashes are
retained. Two earlier build failures and the prelaunch wrapper indentation error
remain failures: relative entry/cache setup, then the isolated symlinked dependency
root outside physical watch coverage. The successful harness adds that real
installed dependency root as a disclosed test-only filesystem accommodation; the
production config changes only the approved auxiliary watch entry. Default
resolver, serializer and transformer remain unchanged, with one worker/external
cache placement. Compiled bundle/map/cache remain external, metadata only in Git.
The former fff1e928 report/status bytes are retained under results/metro/history;
its publication manifest remains an immutable historical checkpoint.
A narrow JS bundle is not the whole Expo app, a new APK, device execution, hardware
qualification, or evidence that the pre-auxiliary APK contains this code. Root's
full application verification and any future Android bundle/package remain separate.
