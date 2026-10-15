# Verification record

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
