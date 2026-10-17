# Independent tracking, editing and correction patterns

Research for [KAL-516](https://linear.app/kal-voe/issue/KAL-516/research-independent-tracking-editing-and-correction-patterns-in-field), October 15, 2026. Documentation only; source inspection, no field execution or accuracy benchmark.

## Finding

Established field apps separate the live position source, the map being inspected, feature editing, and the track recorder. Walkthu can adopt this separation: browsing another page or correcting an asset annotation should neither recalibrate position nor require pausing tracking. Tracking pause and audio pause should be distinct commands. These are implementation and interaction precedents, **not evidence that GPS apps solve indoor tracking**.

The most useful next design default is simple: an explicit **“I'm here”** action updates the current position estimate from that moment forward. Ordinary page navigation and annotation edits do not. Preserve the prior estimate and correction event; defer historical route editing. This is a recommendation under the owner's delegated design judgment, not a behavior demonstrated by the three products below.

## Primary sources inspected

Repositories were cloned read-only outside Walkthu. Links below pin the exact revisions inspected.

| App / revision | Concrete precedent | Limit |
| --- | --- | --- |
| QField `cf8061ae6a329c3461cdb7f38c385dcf7e13b94b` | Distinct positioning source, map-follow state, digitizing coordinate, and tracking session | GIS/GNSS coordinates and prepared layers, not arbitrary PDFs or IMU-only indoor position |
| OpenTracks `3c23a9f5400c7b5b914a221469d76cc019a18296` | Android service owns capture; recorded manual segment boundaries survive stopping/resuming | Not a synchronized walkthrough audio recorder; filtering means recorded points are not every raw sensor observation |
| OsmAnd `0801f55492156928cb6bb5d53203cdff3ea2cd8d` | GPX recording and audio/video notes have separate state and lifecycle methods | Source separation does not establish uninterrupted simultaneous/background capture on target devices |

### 1. QField: current position is distinct from the coordinate being edited

In [`QgisMobileapp.qml`](https://github.com/opengisch/QField/blob/cf8061ae6a329c3461cdb7f38c385dcf7e13b94b/src/app/qml/QgisMobileapp.qml#L375):

- `positionSource` receives position information. `gnssButton.followActive` controls whether position updates move the viewport (lines 411–435). Disabling follow does not replace the position source with the map center.
- The tracking-session repeater passes `positionSource` into each session (lines 1163–1187).
- `coordinateLocator` is a separate digitizing/measurement coordinate. Its `overrideLocation` is set to the GNSS position only when `positionLocked` is true (lines 1298–1314). This supports choosing a feature location independently of the live location marker (lines 1321–1334).

The decisive capture path is [`QfTrackingSession.qml`](https://github.com/opengisch/QField/blob/cf8061ae6a329c3461cdb7f38c385dcf7e13b94b/src/gui/qml/QfTrackingSession.qml#L33): while `tracker.isActive`, position-source changes call `tracker.processPositionInformation(...)`. The tracker has its own feature model and rubberband, rather than consuming the currently edited feature's coordinate. [`QfTrackingModel`](https://github.com/opengisch/QField/blob/cf8061ae6a329c3461cdb7f38c385dcf7e13b94b/src/core/qftrackingmodel.h#L64) provides explicit start/stop and visibility commands.

Background handling is also explicit: the application suspends tracker processing on entering background mode, retrieves collected positions on return, and replays them into trackers (`QgisMobileapp.qml`, lines 453–478). This is an example of separating acquisition from UI processing, not proof that Walkthu's inertial pipeline can run identically on every platform.

**Application:** “Show my position” changes the view; “I'm here” changes the estimate; placing an asset changes the asset. Keep these actions separate. Browsing a downstairs sheet while physically upstairs should be harmless without Pause.

**History limitation:** QField offers device-stream logging only for receivers with that capability ([`QfPositioning` logging contract](https://github.com/opengisch/QField/blob/cf8061ae6a329c3461cdb7f38c385dcf7e13b94b/src/core/positioning/qfpositioning.h#L238)). That is not a general immutable correction audit log. Do not describe it as one.

### 2. OpenTracks: recorder ownership and explicit gaps

[`TrackRecordingService`](https://github.com/OpenTracksApp/OpenTracks/blob/3c23a9f5400c7b5b914a221469d76cc019a18296/src/main/java/de/dennisguse/opentracks/services/TrackRecordingService.java#L158) owns start, resume, sensor setup, and track termination. It starts a foreground service and acquires a wake lock. `newTrackPoint` delivers observations to the recording manager (lines 262–271), independent of editing a map feature. This is an Android service precedent, not a recommendation to bypass current OS lifecycle rules.

[`TrackRecordingManager`](https://github.com/OpenTracksApp/OpenTracks/blob/3c23a9f5400c7b5b914a221469d76cc019a18296/src/main/java/de/dennisguse/opentracks/services/TrackRecordingManager.java#L68) writes a manual segment start on a new track, another manual start on resuming an existing track, and a segment end when stopping (lines 68–116). [`TrackPoint.Type`](https://github.com/OpenTracksApp/OpenTracks/blob/3c23a9f5400c7b5b914a221469d76cc019a18296/src/main/java/de/dennisguse/opentracks/data/models/TrackPoint.java#L43) distinguishes manual starts, automatic starts, ordinary observations, idle events, and manual ends. The manager also starts an automatic segment when a position jump exceeds its distance threshold (lines 194–202).

**Application:** model pauses, restarts, position corrections, and unavailable tracking explicitly. Do not silently draw an inferred straight path through an interval when tracking was paused or unavailable. A correction can begin a new estimated segment while the session and audio continue.

**Limits:** this product uses stop/resume terminology; it is not evidence of an exact Walkthu Pause UI. Its marker constructor copies a track point's position ([`Marker`](https://github.com/OpenTracksApp/OpenTracks/blob/3c23a9f5400c7b5b914a221469d76cc019a18296/src/main/java/de/dennisguse/opentracks/data/models/Marker.java#L36)); this is an observation-at-current-location pattern, **not** permission to treat every proposed asset as the walker's position. The recording manager filters observations before persistence. Do not claim it preserves all raw measurements or supports manual indoor recalibration.

### 3. OsmAnd: track recording and media recording are separate lifecycles

[`OsmandMonitoringPlugin.pauseOrResumeRecording`](https://github.com/osmandapp/OsmAnd/blob/0801f55492156928cb6bb5d53203cdff3ea2cd8d/OsmAnd/src/net/osmand/plus/plugins/monitoring/OsmandMonitoringPlugin.java#L394) toggles `SAVE_GLOBAL_TRACK_TO_GPX` and GPX usage of the navigation service. It does not directly stop the audio-note recorder. Starting recording explicitly starts a track segment (lines 282–289).

Separately, [`AudioVideoNotesPlugin`](https://github.com/osmandapp/OsmAnd/blob/0801f55492156928cb6bb5d53203cdff3ea2cd8d/OsmAnd/src/net/osmand/plus/plugins/audionotes/AudioVideoNotesPlugin.java#L525) exposes audio/video recording state through `currentRecording`. `runMediaRecorder` starts Android's `MediaRecorder` (lines 896–904); media stop/save is a different method (lines 967–987). [`SavingTrackHelper.updateLocation`](https://github.com/osmandapp/OsmAnd/blob/0801f55492156928cb6bb5d53203cdff3ea2cd8d/OsmAnd/src/net/osmand/plus/plugins/monitoring/SavingTrackHelper.java#L515) accepts locations and applies tracking rules without using the currently viewed map center.

**Application:** Walkthu can show “Audio recording · Tracking paused,” with independently controlled lifecycles. This requires explicit implementation and device tests; the source review did not execute simultaneous recording or verify every lifecycle interaction. Also, OsmAnd has a separate automatic-recording path in `shouldRecordLocation` (lines 547–558); copying a global boolean without understanding all paths would not reproduce simple pause semantics.

## Walkthu read-only audit

Inspected Walkthu revision [`f77f57fa2e5977738ef88799bd4da7c88fd9a041`](https://github.com/IsaiahCalvo/Walkthu/tree/f77f57fa2e5977738ef88799bd4da7c88fd9a041).

- [`use-viewer-audio-session.ts`](https://github.com/IsaiahCalvo/Walkthu/blob/f77f57fa2e5977738ef88799bd4da7c88fd9a041/apps/web/src/components/viewer/use-viewer-audio-session.ts) owns recording ID, audio pause time, and completed/deleted recordings. Inputs are walkthrough/recording data, not a viewed page or floor. [`walkthrough-viewer.tsx`](https://github.com/IsaiahCalvo/Walkthu/blob/f77f57fa2e5977738ef88799bd4da7c88fd9a041/apps/web/src/components/viewer/walkthrough-viewer.tsx#L101) wires this separately from page navigation and viewer session persistence.
- [`recording-toggle.tsx`](https://github.com/IsaiahCalvo/Walkthu/blob/f77f57fa2e5977738ef88799bd4da7c88fd9a041/apps/web/src/components/viewer/recording-toggle.tsx#L198) pauses the actual audio recorder. **Do not reuse this control or callback as tracking pause.** Component unmount currently aborts its web recorder and releases the mic; page-view separation is not a guarantee about navigating out of the viewer or OS background execution.
- [`node-actions.ts`](https://github.com/IsaiahCalvo/Walkthu/blob/f77f57fa2e5977738ef88799bd4da7c88fd9a041/apps/web/src/app/actions/node-actions.ts#L100) associates a new node with the active recording. That is capture provenance, not evidence that the device was standing at the node. Node coordinates remain `floorId/pageIndex/xPct/yPct` in [`shared types`](https://github.com/IsaiahCalvo/Walkthu/blob/f77f57fa2e5977738ef88799bd4da7c88fd9a041/packages/shared/src/types.ts#L54).
- Mobile [`masterAudioCapture.ts`](https://github.com/IsaiahCalvo/Walkthu/blob/f77f57fa2e5977738ef88799bd4da7c88fd9a041/apps/mobile/src/features/capture/masterAudioCapture.ts) persists walkthrough-scoped audio with timestamps and recoverable local capture intent. It is useful existing audio plumbing, not a motion tracker.
- Searches of the inspected mobile capture/shared types and web viewer source did not find an existing inertial tracking pipeline to preserve. A future tracker needs its own state rather than deriving physical floor from `activePageKey` or document-local `Floor` identifiers.
- **Tools 4 and 6 remain unidentified.** [`viewer-hotkeys.ts`](https://github.com/IsaiahCalvo/Walkthu/blob/f77f57fa2e5977738ef88799bd4da7c88fd9a041/apps/web/src/components/viewer/viewer-hotkeys.ts) maps letters to tools. Toolbar order and favorite presets do not establish what the user's earlier numbered references mean. No numeric mapping is inferred.

## Recommended bounded defaults

These are proposed architecture boundaries, not an instruction to implement all features now:

| State / action | Effect |
| --- | --- |
| Viewed page, pan, zoom, selected asset | Presentation/edit context only |
| Place/move/edit an asset or old note | Changes that annotation; does not become a position observation |
| “I'm here” on a chosen sheet | Timestamped explicit current-position correction; updates estimates forward from now, retaining preceding estimates |
| Tracking pause/resume | Ends/restarts a track segment; audio continues independently; resume can request a current-position confirmation |
| Audio pause/resume | Controls audio only; retain a mapping between session time and recorded audio time |
| Sensor/capture interruption | Records a gap and uncertainty, rather than pretending there was continuous measured travel |

For an MVP, defer a historical route editor. Keep enough provenance to support one later: original observations subject to an explicit retention policy, estimator/version identifiers, timestamps, correction events, gaps, and the plan/page mapping version used. Corrections should not overwrite sensor readings or silently rewrite the route behind the user. Storage, battery, clock synchronization, and retention limits still require measurement; “preserve history” does not mean retaining an unlimited raw stream forever.

Page links can initially express same-floor membership and relative sheet placement. They need not assert a surveyed transform or detect a corridor/bridge. If sheets lack a reliable geometric alignment, a new “I'm here” confirmation can establish position on the next sheet; the app must avoid presenting an invented continuous metric crossing. This keeps the user's manual recovery interaction useful on poor drawings while leaving room for better registration and map matching later.

The next technical experiment should test the uncertain part—motion estimation and recovery—while these state boundaries stay simple. None of the precedents reviewed establishes indoor room/floor accuracy, the correction budget, cross-device parity, or reliable bridge/floor-transition recognition.

## License and reuse boundaries

- [QField README](https://github.com/opengisch/QField/blob/cf8061ae6a329c3461cdb7f38c385dcf7e13b94b/README.md) and source headers specify **GPLv2 or later**. Use it as a behavioral/source reference; incorporating code into a distributed application requires satisfying applicable copyleft obligations and reviewing dependencies.
- [OpenTracks LICENSE](https://github.com/OpenTracksApp/OpenTracks/blob/3c23a9f5400c7b5b914a221469d76cc019a18296/LICENSE) is **Apache 2.0**; inspected service/model files also carry Apache headers. A more permissive code reference, still with required notices/license and dependency checks; its Java/Android architecture is not a ready React Native module.
- [OsmAnd LICENSE](https://github.com/osmandapp/OsmAnd/blob/0801f55492156928cb6bb5d53203cdff3ea2cd8d/LICENSE) states **GPLv3 or later** for code, and separately restricts artwork/UI/UX under **CC BY-NC-ND 4.0** or other licenses, with additional store-publication language. Do not copy its screens, icons, or UI implementation into Walkthu on the assumption that “open source” means unrestricted commercial reuse.

No external code or assets were copied into Walkthu. Verification: cited source inspection and `git diff --check`; no application code changed, no customer files uploaded, no paid calls, and no runtime tests performed.
