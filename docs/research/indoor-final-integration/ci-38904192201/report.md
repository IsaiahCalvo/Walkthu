# Actual full application CI: native-capture baseline

[Run38904192201](https://github.com/IsaiahCalvo/Walkthu/actions/runs/38904192201)
passes the existing npm `verify:lint` workflow on
fa24ccf106a132d11fa24e32aa9b8ff6c694aede. Job116983557369 runs
12:57:22→13:07:14 UTC on2026-10-16:592s. Install, Verify and all remaining steps
report success. The pinned workflow runs npm ci then the full lint/test/bundle-
audit/shared-web-mobile types/build/client-bundle gate. API data and workflow
are retained; no individual test counts are inferred from job/step statuses.

This commit integrates the actual native capture/CaptureScreen baseline and its
Metro/Hermes proofs. Subsequent native lifecycle dependency, mobile diagnostics,
fixture synchronization, shared geometry/binding/clock exports are newer source.
`source-match.json` explicitly records those changed application/package objects;
this success is not a current-root full pass. Their focused actual checks are
separately retained; fresh full verification must cover the final integration.
Neither JavaScript CI nor a successful export compiles Android APIs/JNI/APK or
establishes physical phone positioning accuracy. No production merge occurred.
