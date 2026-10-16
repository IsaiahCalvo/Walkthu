# OriginalFlow mount independent integration audit

No new source blocker was found in the reviewed f615620f mobile mount and
396e715c runtime. Six independent authored cross-chain controls passed on
Node22.23.3. This is a bounded source/contract conclusion, not hardware or live
pose qualification. The separately assigned React StrictMode lifecycle check is
outside these controls; subsequent amendments require their own evidence.

`source-inputs.json` identifies 29 mount and 10 runtime source Git blobs and
SHA256s. Each was compared with the immutable commit and current source bytes.
The nine selected emitter/bridge/decoder/engine sources used by our controls are
listed separately; this is not a full installed-tool or transitive import audit.
The audit tree is based on 8f2b0b3b. No product files were changed.

## Reviewed behavior

- `NativeTrackingProvider.tsx:12-30` keys source selection to the current request,
  requires an explicit exclusive choice, and gates OriginalFlow on its distinct
  asset capability. Asset availability is not camera or estimator readiness.
- `OriginalFlowIndoorSession.tsx:35-77` retains only the current processing frame,
  withdraws source authority before awaiting disposal, ignores retired callbacks,
  and blocks restart when disposal is unconfirmed. Backgrounding retires the run.
  Its capture UI is source-only: no local plan, fixes or independent map engine.
- `OfflineOriginalFlowNativeHost.tsx:14-48` validates the fd775 frontend, 659
  backend, owner/origin and failed-parity/unknown-geometry declaration. Its real
  profile comes from the current native frame. `owner.mjs:3-7` orders pending
  start/create, controller close, then asset stop; cancellation cannot publish a
  newly ready runtime. Unconfirmed disposal remains unknown.
- `controller.mjs:31-84` revalidates current profile, source clock/order and native
  scope, admits one process flight, verifies actual consumed watermark and emits
  exact source evidence. The root-owned startup issue was corrected in f615:
  the 250ms gap gate begins after actual `port.process` admission, while rollback,
  owner and model checks already apply. Startup source history is not fabricated.
- `input.mjs:12-45` bounds queued and in-flight records (64 each, 128 total),
  validates actual IMU registrations and current image/profile, and rejects
  overflow rather than dropping history. Candidate consumed time must equal the
  backend's actual consumed value. The 512-feature allowance is explicit to this
  source; it does not change the old default or establish geometric health.
- `client.mjs:10-34` and `webview-host.mjs:7-27` enforce current context,
  one flight, exact request order, receipt/result and retirement. The 900ms
  process deadline is an engineering bound. `runtime.mjs:21-25` retains full
  local-only solver data outside the UI result; post-loss raw finite poses are
  not revived as provider candidates.
- `original-flow-viewer-source.ts:21-70` preserves source/consumed timestamps,
  optical/backend epochs and current-frame evidence. It uses the distinct
  OriginalFlow provider/source/protocol and a separately declared receipt-only
  JS clock. Loss or changed world/model retires authority. Unknown physical up,
  error, floor and walking direction remain unknown.
- `NativeViewerHostBridge.ts:73-143` preserves same-walk query/hash navigation,
  retires changed context, checks current request identity and rejects readonly
  delivery. The web decoder independently checks native registration/watermark
  provenance. `native-provider.ts:116-149` preserves the OriginalFlow world epoch;
  Web receipt time is separate and does not become acquisition time. The wire
  does not carry/attest calibration matrices; the native profile owns its
  experimental prior and model restart identity.

## Actual independent controls

The exact command is in `control-receipt.json`: pinned Node22, one Vitest worker,
CPU2, original 5s case/10s hook limits, 170s execution/180s whole allowance.
All six passed; execution wall was 5.407088s and post-publication whole observation
6.130545s. The child group and adopted children were absent; selected source
hashes stayed unchanged. Root full verification occupied CPU1/4 and native APK
work CPU0; this is not a quiet performance measurement.

The controls execute the actual mobile emitter, HostBridge injection string in
an authored VM window, web decoder/provider and shared engine. They cover two
explicit map fixes followed by translation; same-walk browsing preserving the
physical page; stop/restart and late callbacks; world reset; independent web IMU
registration rejection; and readonly refusal. No component/camera/Worker/WASM,
native device, GT or estimator replay is executed by these controls. A positive
fixture candidate is not evidence that an actual phone produced one.

`saved-proof-read.json` separately binds the committed d769c7ce runtime
summary/receipt/observation: the actual packaged software string channel completed
four frames, zero conditional candidates, with disposal and Worker termination,
11.009317s inner and 12.362157s outer. This audit read those small saved artifacts;
it did not rerun or independently reconstruct the raw transaction stream. The
earlier second-frame timeout/disposal-unknown failure998a is retained. Authored
calibration fixtures, failed numerical affine parity and unknown hardware/live
latency remain explicit. No default promotion or physical accuracy follows.

Two metadata-binding preparation errors occurred before controls (an assertion,
then an incorrect nonexistent clock-module path); the final manifest instead
binds the clock implementation in `engine.ts`. Neither attempt ran tests/data.
