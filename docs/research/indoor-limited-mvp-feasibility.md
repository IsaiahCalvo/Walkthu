# A limited indoor-tracking MVP and the next falsification trial

Issue: KAL-517. Date: October 15, 2026, America/New_York.

Status: Research recommendation, not an implementation or accuracy result. Reviewed the six earlier reports below and checked the pinned HuMoLiRe, RoNIN and Fusion primary source files listed under Sources. No sensor acquisition, model inference, field walk, customer-file upload or paid call was performed. Numerical gates newly proposed here have not been accepted by the owner.

## Recommendation

Keep the product aspiration: enter a building, mark “I am here,” then walk naturally while recording and annotating. Build confidence in that aspiration through a small native-device experiment before committing to production automatic tracking or automatic PDF understanding. None of the inspected engines or datasets establishes room/hallway and floor usefulness on all the requested devices, with natural note-taking and at most two position corrections after the initial confirmation in a 30-minute same-floor walk. [E, V, P]

A limited product increment can supply dependable explicit location confirmations, page links, capture and independent editing. An automatic motion estimate should remain experimental until the trial supports it. The manual foundation has value, but **it does not fulfill the automatic-tracking goal**. A failure of the experimental tracker is a reason to narrow its claim or investigate a specific weakness, not to rename manual annotation as successful automatic tracking.

The owner has accepted room/hallway plus correct-floor usefulness, the two-correction same-floor target, honest uncertainty, offline operation after preparation, native mobile use, direction of movement rather than body-facing direction, and independent pause/resume of tracking and audio. Background/lock continuity is a requirement to investigate, not a demonstrated capability. Q10 historical route repair was delegated to us; page linking is the owner's proposed interaction, not an approved requirement for a complete surveyed building model. [Decision provenance: current interview, summarized in KAL-517]

## The feasibility assumption to test

A starting point fixes one part of initialization. It does not by itself establish every other unknown.

| Needed information | What one “I am here” point supplies | Remaining evidence and practical consequence |
| --- | --- | --- |
| Current plan position | A user-selected position with placement uncertainty | The action must explicitly mean current location, independently of viewed page or asset placement. |
| Movement direction in plan coordinates | No unique rotation between an arbitrary inertial frame and the plan | Known map orientation plus a reliable motion-heading estimate, or another distinct observation, is needed. Device compass direction is not automatically walking direction. |
| Distance in plan coordinates | No unknown metres-to-page scale | A checked drawing scale/dimension or other correspondence is needed. Metric IMU units alone do not calibrate a not-to-scale drawing. |
| Building and physical floor | Only what the selected plan/location actually identifies | Page order and browsing do not determine physical floor; relative pressure change does not name a destination floor. |
| Relationships between sheets | Nothing unless already prepared | Directional links establish relationships, not exact scale, rotation, overlap or registration. Lack of precise registration must remain explicit. |

These are geometric/observability deductions, grounded in the initialization used by existing systems and the platform sensor definitions, rather than a claim that a particular calibration UI is mandatory. HuMoLiRe explicitly loads both `starting_position` and `starting_heading`; its PDR path also uses a configured step-length gain. RoNIN's research loader aligns sensor orientation using initial Tango orientation and start calibration. Neither can be transferred into an “entrance pin only” experiment without accounting for the extra knowledge. [H-main, H-pdr, R-global, P]

The intended simplicity remains achievable as a **hypothesis** if reliable document metadata or already verified registration supplies these quantities behind the scenes. If it cannot, count any second point, direction gesture, known dimension, preparation work or calibration walk as setup burden. Do not quietly give the estimator a surveyed heading and metric map, then report success for a one-point setup.

A simple illustration: a 5-degree heading error after 20 metres produces about 1.74 metres of sideways error; a 10% map-scale error produces 2 metres of distance mismatch. These are geometry calculations, not measured tracking drift. Even modest initialization errors can matter at neighboring doors. Conversely, the absence of a unique heading at the entrance does not prove tracking is impossible: later non-symmetric motion/map observations may constrain it. That recovery must be causal and measured.

Without trustworthy anchors or distinguishing map features, symmetric corridors can remain ambiguous. Gravity helps constrain device tilt; it does not uniquely determine an absolute horizontal direction. Fusion exposes orientation/bias estimation and optional magnetic or external heading; it is not a position, body-heading or floor estimator. An IMU on a tablet left on a table cannot observe the absent person's walk. Explicit pause/resume is therefore useful even if automatic pause detection is investigated later. [F, P, L]

## A useful limited increment

The following is a recommendation for a bounded feature foundation, not authorization to implement it in this research ticket.

1. **Explicit current-location action.** “I am here” stores a timestamped page/location assertion; distinguish it visually from dropping an equipment node. The app can show when that position was last confirmed. An old confirmation must not look like an up-to-date automatically observed position.
2. **Directional page links.** Preserve the owner's left/right/top/bottom interaction and same-floor grouping. A floor can flow across an entire sheet boundary; no “single hallway bridge” prerequisite is needed. Do not derive a traversable boundary, exact transform or geographic north solely from a link. The directly inspected Galaxy split spans a broad seam; GLI has a visible connector in an aerial inset but unverified floor landing locations. Neither depends on finding one special hallway. [G, S, L]
3. **Independent audio, tracking and editing.** Browsing, placing assets and correcting notes on another page must not relocate the tracked device, whether tracking is running or paused. Pausing is optional for deliberate interruptions; it must not become a workaround required to edit a remote sheet. Resume can request a fresh position. Audio continues under its own control.
4. **Experimental estimate when qualified.** Show movement and uncertainty only on a tested device/capture path with the required initialization. If observations or registration become inadequate, mark the live location uncertain and keep capture/annotation usable. No silent hallway snapping through an unverified map.

For Q10, defer general historical route editing from the first increment. Editing the anchor/text of an earlier note changes that note. If a later feature corrects the past trajectory, retain the original observations and record the correction's effective historical time; do not interpret it as “I am here now.” No additional abstract owner decision is needed to choose this conservative scope.

This increment should accept the customer's actual sheet, even if automatic spatial preparation fails. Do not make full manual wall tracing, paid/user-managed AI, mandatory camera scanning, Wi-Fi or beacon installation prerequisites. Existing source extraction, optional compact recognition and later reviewed geometry can improve automation independently. The ClickUp samples include not-to-scale scans, noisy marks and rasterized overlays; a clean vector drawing is not a universal assumption. Plot and the anomalous visitor map remain excluded. [N, S]

## The exact next trial

### Gate A: can one intended device capture the required observations?

Pick **one physically available native mobile device used in the intended way**, recording its exact model, OS, app/build, sensor availability and permissions. Prefer the device the owner actually uses to annotate; using a phone only because it is easy would not qualify tablet note-taking. A tiny diagnostic/logger is the next implementation task, separate from this report. No device is qualified by this report. The existing mobile app is Expo/React Native on iOS/Android; Surface needs its own acquisition path. [P]

First run a short smoke test, then use the same logger for a 30-minute walk with real audio recording, photos, typing/stylus input, stops, portrait/landscape rotations and natural holding. Include one 30-second screen lock and one 30-second switch to another app. Log the transitions; never interpolate them into apparent sensor coverage.

Capture raw acceleration/gyro and available fused orientation, magnetic/pressure/step readings, with units, frames and source timestamps. Log sample receipt times separately, clock mapping to audio, gaps/restarts, lifecycle and photo/audio events. Preserve raw observations rather than only rendered-dot positions. Check sensor timing against the chosen estimator's input contract; requesting 100 or 200 Hz is not evidence of receiving it. Native access improves the available paths but does not guarantee uninterrupted background IMU delivery; the documented iOS, Android and Expo limits need device measurements. [P, R-global]

**Capture decision:** proceed to motion scoring only if the foreground data can support the selected baseline with explicitly handled gaps and the audio/photo workflow remains usable. Report every lock/switch failure separately. A demonstrated background failure narrows the experimental support claim; it does not silently satisfy the owner's requested continuity. No new universal sample-rate or battery acceptance threshold is invented here. Logs, completeness tables and interruption evidence are the deliverable.

### Gate B: does the captured motion give useful live-like location?

Use one accessible physical floor with independently checked room identities and a route crossing adjacent doors, two turns, a repeated/similar corridor and a longer open stretch. Start at an entrance and walk naturally for 30 minutes. An observer records checkpoint positions and room-entry/exit times independently of the app; do not feed that stream into the estimator. Use an independently checked reference for metric checkpoint coordinates and record its uncertainty. The supplied drawing is a candidate constraint, not unquestioned reference truth. Observer video, if used only for validation, is excluded from runtime inputs and remains local.

Before recording, freeze a manifest stating exactly what the algorithm receives: entrance point, initial floor, any scale/orientation calibration, sensor channels, plan version/registration, permitted map features and gap policy. If reliable scale/orientation is absent, keep that uncertainty in the actual experiment. A second, explicitly labeled diagnostic may use surveyed scale/heading to distinguish initialization failure from motion failure. Its result cannot count as entrance-only success.

For the smallest causal replay, log two explicit user position confirmations at precommitted times, for example minute 10 and minute 20. These consume the owner's two-correction budget. The schedule is fixed before examining errors, so no oracle chooses favorable resets after the walk. This tests performance under two scheduled corrections; it **does not** establish that users will notice drift or that an adaptive correction UI will meet the same burden. A later live-estimator walk must test that interaction if the replay shows promise.

Compare on the same logs:

- A simple orientation/step PDR baseline without map constraints, with the same allowed initialization and corrections.
- The same baseline with only trustworthy, explicitly supplied map constraints. Do not hand-perfect the whole map and imply automated noisy-plan extraction was tested.
- A learned baseline only when its input contract and commercial research/artifact rights are resolved. It is optional for the first falsification run.

Run both zero-correction and two-correction variants. At time `t`, use only samples and confirmations available by `t`, retaining actual delivery/batching latency. Freeze model parameters before scoring. Do not use future fixes to align scale/heading, select the best orientation source, retrospectively choose reset times or improve the earlier live dot. Backward smoothing/history repair can be reported separately as a later history-quality result. RoNIN's orientation selector can inspect whole-sequence error metadata, and its loader uses reference orientation; an honest adapter must remove those privileges. [R-global, R-select, V]

One run can expose a failure; it cannot establish reliability. If it passes its preregistered gates, repeat a second 30-minute run with a different person and route order, keeping that run untouched during tuning. Only after that should we spend on a larger held-out evaluation. Report both runs separately rather than averaging away the worse case.

### Score usefulness, uncertainty and burden together

At independent metric checkpoints report horizontal error, time/distance since correction and initialization residuals. Between checkpoints, do not invent exact position ground truth. Where the observer knows room/hallway membership continuously, report time-weighted correct/incorrect/uncertain membership, correct physical floor, and ambiguous doorway intervals under a declared labeling rule. Distinguish body/room location from moving-hand sensor position. [V]

For a 30-minute walk, partition assessable time into **correct actionable location**, **wrong actionable location**, and **uncertain/unavailable**. Also report the longest confidently wrong interval, longest unavailable interval, correction requests/count/interaction seconds, stationary drift, handling-specific errors, gaps, audio/photo failures and clock/reference uncertainty. Include paused time and explain denominators. An “always uncertain” tracker must not pass simply by avoiding confident errors.

As a **proposed engineering continuation gate**, freeze before scoring: at least 90% correct actionable room/hallway-plus-floor time, at most 1% wrong actionable time, and no confidently wrong episode over 10 seconds; the owner's two corrections after the initial confirmation remain the cap for the same-floor run. These numbers are new proposals, not owner-approved product acceptance criteria or source-reported performance. If reference timing cannot resolve 10 seconds, improve the reference or choose a defensible preregistered threshold. Report raw scores even when the gate fails. “Correct actionable” requires a declared room/area decision, not an uncertainty region that covers the entire building.

If the trial fails, identify whether missing acquisition, map initialization, motion/carry estimation, map conflict or recovery caused it. That creates a specific next experiment. It does not justify adding excluded hardware or assuming more AI fixes the physics.

## How to expand without premature infrastructure

Keep only the boundaries required to preserve evidence and independent workflows:

| Boundary to retain | Minimum purpose | Defer until evidence warrants it |
| --- | --- | --- |
| Physical session versus document/editor state | Opening an old page cannot teleport tracking | Complete semantic building/digital-twin framework |
| Timestamped observations/corrections versus estimates | Causal replay, audit and estimator comparison | General event-sourcing platform or plugin marketplace |
| Page-local anchors versus optional registered spatial frame | Page links work before exact alignment; unknown scale/rotation stays explicit | Full IndoorGML import/export or mandatory complete topology |
| Device capability/capture record versus estimator input | Qualify real sensor paths and handle gaps/units | Universal cross-platform abstraction before a second adapter exists |
| Estimate plus uncertainty/status versus audio/capture control | Pausing/loss does not stop notes or fabricate motion | Automatic historical repair and sophisticated multi-hypothesis UI |

After promising same-floor results, qualify an actual second mobile family/carry style; do not infer tablet performance from a phone. Then run a short stair/elevator extension with explicit arrival-floor confirmations as necessary, reporting those confirmations separately from the same-floor budget. Test pressure-missing devices and floor numbering instead of assuming barometer parity. Surface remains in scope: run its sensor/capture probe early enough to expose an architectural blocker, but do not build a Windows tracking UI or claim parity before the simple native path has evidence. The user's lock/background requirement remains a visible qualification item throughout. [P, L, V]

For split sheets or poorly drawn bridges, first test page-link and explicit “I am here” recovery with unresolved registration. Automatic overlap/connection recognition can be an independently measured improvement later. The first sensor trial should not wait on solving every noisy-plan parser, and a positive sensor trial should not be presented as proving arbitrary-plan understanding.

## Reuse and sources

Existing source reports are evidence inventories, not independent field benchmarks. Superseding scope notes in the supplied-plan report take precedence over historical examples.

- **P:** [Device/platform source audit](https://github.com/IsaiahCalvo/Walkthu/blob/fc123ea991fc162984546b6f6794317fce57996f/docs/research/indoor-platform-capabilities.md). Official platform sources include [Android sensor overview](https://developer.android.com/develop/sensors-and-location/sensors/sensors_overview), [Apple Core Motion](https://developer.apple.com/documentation/coremotion), and [Expo pedometer limitations](https://docs.expo.dev/versions/latest/sdk/pedometer/). These were audited in P, not newly field-tested here.
- **E:** [Engine source audit](https://github.com/IsaiahCalvo/Walkthu/blob/7281bf50edb2bd42b6ae5eef0f0eb7357dc4ddb0/docs/research/indoor-tracking-engines.md).
- **V:** [Validation/data audit](https://github.com/IsaiahCalvo/Walkthu/blob/5701454e7940d65d9854d95af273cf5341501bc0/docs/research/indoor-tracking-validation.md).
- **L:** [Plans/physical-level audit](https://github.com/IsaiahCalvo/Walkthu/blob/f1c7f6e3e2121a5fad2c144df1af2a060580f504/docs/research/indoor-floor-plan-and-levels.md).
- **S:** [Verified Schneider source baseline and provenance correction](https://github.com/IsaiahCalvo/Walkthu/blob/e97d07cd68f3fa59bf3324bbbdfbac5ed6c14c3b/docs/research/indoor-supplied-plan-evidence.md). Project Galaxy is one physical floor split across sheets; no automatic one-hallway bridge inference is established.
- **G:** [Galaxy and Gaming Laboratories International source inspection](https://github.com/IsaiahCalvo/Walkthu/blob/8d7b9c0/docs/research/indoor-sheet-links-and-gli.md), reciprocal Galaxy match lines and GLI drawings/aerial; this companion agent inspected the originals, not a model.
- **N:** [Actual ClickUp noise/processing options](https://github.com/IsaiahCalvo/Walkthu/blob/306cfdc906eea4aa5487715cf4352ed04d8e0caf/docs/research/indoor-clickup-noise-ai-options.md). Plot access language there is historical; the owner dropped Plot as a source prerequisite.
- **H-main:** HuMoLiRe [main experiment at inspected revision](https://github.com/anisghaoui/humolire/blob/29c5bfc0276dac38c7a7c70e2a2d6dc60cb328e0/humolire/main.py#L46), especially initial position/heading, filter updates and later landmark scoring. Raw source rechecked for this report.
- **H-pdr:** HuMoLiRe [PDR implementation](https://github.com/anisghaoui/humolire/blob/29c5bfc0276dac38c7a7c70e2a2d6dc60cb328e0/humolire/PDR/PDR.py#L11), configured Weinberg gain and position integration; raw source rechecked. HuMoLiRe's [README](https://github.com/anisghaoui/humolire/blob/29c5bfc0276dac38c7a7c70e2a2d6dc60cb328e0/README.md) grants software/data CC BY 4.0 according to E; inherited editor and separately imported predictions need independent rights inspection before reuse.
- **R-global:** RoNIN [feature/frame construction](https://github.com/Sachini/ronin/blob/805b7f0f28bb164ce89ada9ac05a9470dbe3d715/source/data_glob_speed.py#L35), especially initial Tango quaternion, start calibration and global rotation; raw source rechecked.
- **R-select:** RoNIN [orientation-source selection](https://github.com/Sachini/ronin/blob/805b7f0f28bb164ce89ada9ac05a9470dbe3d715/source/data_utils.py#L106), end-alignment-error selection; raw source rechecked. E/V separately inspected [GPL code](https://github.com/Sachini/ronin/blob/805b7f0f28bb164ce89ada9ac05a9470dbe3d715/LICENSE) and [author data/model terms](https://ronin.cs.sfu.ca/). Non-commercial/scientific restrictions on released data/weights are not cleared by source availability; do not assume company R&D or distribution is permitted without the actual grant.
- **F:** Fusion [README](https://github.com/xioTechnologies/Fusion/blob/a8d7224f36a0ec82345ef49a3db50e65f8d3bab8/README.md), raw source rechecked: orientation inputs, magnetic rejection, bias estimation and calibration limits. E inspected its [MIT license](https://github.com/xioTechnologies/Fusion/blob/a8d7224f36a0ec82345ef49a3db50e65f8d3bab8/LICENSE.md). Reusable orientation plumbing is not a complete indoor tracker.

Only this Markdown report is changed. Verification: `git diff --check`; application tests are unnecessary for documentation-only research.
