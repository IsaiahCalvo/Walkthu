# Indoor MVP completion audit

Source-only review on 2026-10-16 at `504746fd061a0f27fadb37f53abc7e4668280f0c`
(requested checkpoint `6995dfd` had advanced). No browser, test, build, sensor
recording or numerical dataset was executed/read for this audit. Existing
123-check WebXR and 49-test provider evidence was inspected, not repeated.

The actual viewer page-link workflow is delivered. Standard WebXR has an
executable conditional positioning path through the actual provider, shared
engine and plan marker. It requires a capable runtime, usable DOM overlay and
two separated explicit fixes while that source is eligible. Authored Chromium
desktop/mobile layouts demonstrate this integration, not physical hardware
availability, drift, floor accuracy or iPhone compatibility. The cross-device
tracking Goal remains incomplete.

## Shortest ranked implementation work

1. **Expose real registration progress and correct first/second-fix guidance.**
   `indoor-tracking-panel.tsx:14` always asks for a second position when the
   engine awaits registration. But `engine.ts:229` creates a tie only from an
   eligible provider pose at the explicit fix. An initial fix before camera
   startup cannot become an anchor retroactively. The common sequence “I am
   here → start camera” therefore needs two fresh fixes, despite the second-fix
   message. Add snapshot progress based on an actual current compatible source
   and tie; retain all eligibility/registration gates. Cover fix-before-source,
   first source-backed fix, insufficient separation, second fix and loss/reset.
   Use one short instruction; never count `lastConfirmedFix` as a source tie.
2. **Retire pending WebXR start admission on stop, including panel state.**
   `webxr-provider.ts:265` uses a shared `starting` boolean cleared only by the
   pending request's `finally`; `stop():322` changes generation but not that
   flag. The panel's `cameraStarting` also awaits the old promise
   (`indoor-tracking-panel.tsx:94`). Pause/disable during unresolved session
   permission can block a fresh start until the old prompt resolves. Use
   generation-owned admission and UI completion guards, preserving late-session
   disposal. Test both old-first/new-first completion orders; no new phone walk.
3. **Wire an explicit local physical-level catalog into both sheets and fixes.**
   `use-viewer-page-links.ts:27` calls the sheet adapter without its supported
   physical-floor bindings; `page-link-sheet-adapter.ts:8` therefore leaves every
   sheet unassigned. The picker can show “Pending floor confirmation” but cannot
   complete that binding. Meanwhile the location panel creates a new opaque
   level ID for every selected different-level fix (`:127`), with no way to
   return to an already named physical level. Add explicit reusable level IDs
   and per-sheet binding, locally persisted with revision/conflict protection.
   Browsing, annotation and binding must never emit a present-location fix.
   Directional links must remain separate from metric registration.

These are executable code tasks, not requests for the owner to supply another
walk. An optional last-confirmed-point marker could improve unsupported/manual
use, but must say “last confirmed” rather than imply current tracking: currently
the panel draws only `pageEstimate` (`:144`).

## What already works, and what it does not establish

The Link button follows Pin in `walkthrough-viewer.tsx:308`. The actual overlay
isolates the selected page, uses 28px visible/44px hit controls, real thumbnails,
connection captions, replacement/unlink review and view restoration. Versioned
IndexedDB persists links on this browser/device; readonly access, asset revisions,
conflicts and storage failures are explicit. This is not shared/server storage.
`page-link-host-validation.md` and `indoor-runtime-integration.md` retain the
executed evidence. No clean walls, floor-plan parsing or AI is required.

The latest `xr-unknown-browser-results.json` records two XR layouts plus one
unsupported manual layout on app tree `7a7c919f7aa23fc0366811921c71f3d24c6baa9a`.
Each XR layout uses eight authored fixes: two initially and two after each of
three injected faults. Fresh source poses alone deliberately do not restore
registration. Linking preserves the physical fix, and unsupported XR invents no
marker. The saved 123-check independent audit explicitly limits all hardware to
authored inputs. Current root's app tree is `5a931c063ba9c8dbb400b10afcee31b05d464339`;
the older executed app-tree identity must not be relabelled as a new full gate.

Registration is currently same-page/asset/floor only
(`shared/src/indoor/registration.ts:33`); adjacency cannot carry the marker
automatically across sheets. Optional metric page correspondence is a separate
future registration feature, not a reason to reinterpret edge direction as
scale, orientation or true north. A loss discards registrations conservatively.

## Remaining motion-source and release dependencies

The actual camera/DeviceMotion fallback records local raw candidates and unknown
timing/calibration; it does not call the compiled reactor. No reactor/IncrementalClient
import was found in the web/mobile application source. The real persistent
kernel executes in experiments, while current camera K/distortion, native
acquisition timing and camera–IMU extrinsics remain unknown. Connecting arbitrary
pixels/receipts directly to that kernel as calibrated inputs would fabricate
missing information. Continue the already active original frontend and
incremental-support work, then connect a bounded local pixel/frontend/kernel
session behind the existing capture admission contract. Keep pose output disabled
until required metadata and support are defensible; a missing adapter is code to
implement, not proof the platform is impossible.

Free iOS native URL hosts exist, but the pinned HelloXR/iQ3 bridges reproduce
transform/overlay errors and omit quality/reset information
(`ios-free-native-xr-hosts.md`). They cannot be silently accepted by the standard
provider or declared the owner's installed runtime. A default-off diagnostic
adapter is executable future work; physical qualification remains unknown.
Neither that route nor Expo DOM/WKWebView requires a paid SDK by definition.

No automatic stairs/elevator/floor-count solution, complete 30-minute raw history,
offline-reload plan package or cross-device shared link persistence is established
by current evidence. Pressure, magnetics and optional radio/ranging remain useful
candidates rather than integrated live floor/position truth. No new owner walk,
customer upload, payment, app/QR change or production merge is a dependency for
the ranked code work. A fresh integrated application gate remains required after
new app changes; the continuation document retains prior failures and exact
source/test boundaries.
