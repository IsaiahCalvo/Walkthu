# Verification record

## Version0.3 compact recording screen

The introduction collapses upward over260ms on Play (instant with Reduce Motion), moving the timer/controls to the top; recovered stopped tests also open compactly. Controls remain outside the sensor ScrollView. Granted-permission text, instructions, repeated explanations and device metadata paragraphs were removed. Only blocked-permission/actionable-error notices appear. Eight sensor rows each use one horizontal line with a live value and measured Hz/sample count; vector magnitude replaces multi-axis text in the display while all original axes remain in the recording. Steps/location are event-driven and do not get misleading stale warnings from silence alone. Send appears only after Stop; capture, permission requests, upload/recovery logic and recording limits are preserved.

`npm run verify` passed19 existing tests and the iOS plain-JS export. This is a UI-only iteration; no new sensor test or phone walk is requested from the owner, who is at work. Native visual/animation behavior has not been physically checked by the agent.

## Version0.2 controls and private inbox

The initial build was opened on a physical iPhone and produced the owner's attached 80.310-second trace: 6,567 events, no reported buffer drops, four distinct 1,613-sample streams at20.08Hz. See `docs/research/iphone-first-capture-audit.md` for the derived audit; no raw recording was committed. Raw magnetic observations were50seconds apart. Installed expo-sensors57.0.3 iOS source confirmed missing milliseconds-to-seconds conversion in the uncalibrated module; the narrowly scoped iOSSDK57 argument workaround still needs a fresh phone trace to verify achieved cadence.

Updated Play/Pause, turn-side, stop/return controls, automatic permission-gated location, actual sample/value/rate displays, stopped-test persistence/recovery and one-tap private sending compiled in an iOS plain-JS export (627modules). `npm run verify` passed19 recording/control/upload/auth tests and the export. `expo install --check` passed. Controls preserve pause intervals and sensor data; old callbacks are guarded. Upload tests cover offline retention, retry identity, double taps, ambiguous conflicts, overwrite prevention and size/unfinished validation.

The isolated inbox in existing connected Supabase project `cvamwtpsuvxvjdnotbeg` was created with RLS and insert-only client grants. Live synthetic API checks: insert201; read/update/delete401; expected duplicate409; unfinished test401. Authorized connector retrieval succeeded; only the synthetic fixture was then deleted. Security advisors had zero findings for `phone_lab`; unrelated pre-existing project findings were left unchanged. No new subscription or capacity purchase; existing organization subscription is Pro, so this uses its included allocation rather than claiming that backend subscription is free. Pilot bounded to30submission attempts/8MB JSONB each; client6MB and30kevents. Real phone Send test, local stop/recovery and corrected raw-magnetometer cadence await the updated phone trial.

## Free static phone delivery — current result

The no-Expo-login route is deployed to `https://walkthu-phone-lab.vercel.app` on the existing Vercel Hobby account. Deployment `dpl_2Xm3vSS3n23qCRcvGfW9McMXShyj` reached READY; compiled source commit `94f0e6e`. The stable experience is `exps://walkthu-phone-lab.vercel.app/manifest.json`. No Expo credential, cloud restart, native build purchase or paid plan was used.

Actual public HTTPS checks passed: manifest HTTP200 with `expo-protocol-version:0`, `application/expo+json` and `Cache-Control:no-store,max-age=0`; runtime `exposdk:57.0.0`; UUID `65df9a9b-c16a-425b-aa80-48b49275176c`; launch JavaScript HTTP200, 962060 bytes, SHA256 `af65cb0a5dd68a22ce8d831e6c15dfba4156a3667859c85b1693b3280835252d`, matching local export. Landing page and QR returned HTTP200 without sign-in; remote QR bytes matched the generated artifact. Export `--no-bytecode` bundled 620 modules; all seven recording/auth tests passed. Local checks confirmed no developer/internal configuration in the manifest and valid identity/runtime/hash/header settings.

This establishes publicly hosted artifacts, not a physical phone launch or sensor-delivery success. Owner scan and a real short walk remain necessary. Compatible updates use the same experience address on reopen/reload; live hot updates during a recording are not provided by static hosting. The earlier failed tunnel and optional EAS-authorization notes below are historical and no longer block this route. Only the isolated sensor experiment was uploaded; no plans, recordings or credentials.

## Earlier checks and limitations

October 15, 2026. This is an isolated SDK 57 experiment, not a production tracking change.

- `npx expo install --check`: dependencies up to date for SDK 57.
- `npm run verify`: passed three synthetic recording tests and exported the iOS JavaScript/Hermes bundle (613 modules). The tests cover preserving observable gaps, excluding late events after stop, and reporting bounded-buffer loss.
- Local Expo server: an iOS manifest request returned HTTP 200, runtime `exposdk:57.0.0`, a launch asset and the correct experiment name. The server was then stopped; this is not an always-running phone link.
- `node --check run-test.cjs` and `bash -n run-test.sh`: passed.
- `npx expo whoami`: not logged in in this environment. No credentials requested or supplied here. Same-account tunnel access and opening in physical iPhone Expo Go were not tested.
- No actual sensor trace, physical walk, microphone/camera concurrency or positioning accuracy result exists from these checks. This first app collects motion only, not the later 30-minute trial.

Follow-up: the expanded app now records calibrated/raw magnetic fields alongside motion/pressure, and optional OS location after explicit permission. SDK57 compatibility and an iOS export of 620 modules passed. The recording plus private-credential tests passed (7 total); private-file checks reject group/other-readable files and symlinks, using dummy test values only. Publisher syntax and local preflight passed. Expo and EAS still report signed out, no dedicated remote project exists, and no permanent QR has been generated or authenticated update published. The prepared cloud-Secret/setup route has not received a real token. Survey source was inspected read-only; its production QR/update branch was not changed.

The repository-wide `npm run verify` was also started on the unchanged main-worktree application. Shared tests passed (82 assertions), but unmodified web PostgreSQL-contract and PDF annotation suites reported failures. The broad run was stopped after those failures; it did **not** pass, and later broad checks were not reached. No unrelated production files or tests were changed to address them. The standalone experiment's checks above are separate from that full-app gate.

No production dependencies or application source were changed. The experiment has its own package manifest and lockfile; node_modules, exported bundles and recordings are excluded from Git and the downloadable source archive.
