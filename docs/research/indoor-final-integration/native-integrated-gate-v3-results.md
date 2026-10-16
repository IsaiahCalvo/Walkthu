# Actual integrated gate v3 — failed

Executed `npm run verify:lint` with official checksummed Node22.23.3, VITEST_MAX_WORKERS=2, CPU0,1. Source3910e688699525b898ab0c1d9f38dbff545d01ce and all recorded app/package/dependency/runtime trees stayed unchanged. Other concurrent native/replay tasks occupied separate cores; shared memory and host scheduling remained shared. This is not an uncontended performance trial.

Actual receipt: native-integrated-gate-v3.json. LogSHA256817d381cbd13c207b670e8b21649185423d5ced057fc0aaf5d5c744341952358. Npm exit1, no supervisor timeout or interrupt, elapsed1388.680862s, owned/adopted process residue empty after0.492049s cleanup.

Lint and548 shared tests passed. Web:293 files passed,5 failed;2166 tests passed,7 failed. Original limits were retained:

- Viewer smoke pin-notes workflow exceeded5000ms; page-link host case could not find the initial pin within its default1000ms. Both failures precede entering link mode.
- Annotation mutation setup hook exceeded30000ms.
- Audio exact-reference case, account-delete trigger case and two imported-PDF SQL cases exceeded30000ms.

No assertion mismatch is reported for the five PostgreSQL failures. This does not prove contention caused them. The unchanged four smoke cases and all four failed database files are now being checked with one worker and original case/hook timeouts, on CPU0,1. The focused command/receipt preserves its actual arguments and environment. No test timeout or product threshold has been relaxed.

Later mobile tests, bundle-audit, types, build and client-bundle audit were not executed because the command stops at failed web tests. No final application pass is claimed.

The executed supervisor/receipt contain a stale descriptive `total_planned_phase_cap_s:2480` copied from v2. Actual declared phase caps are3600 execution +30 preflight +20 cleanup +30 postcheck =3680s, and measured phases fit their declarations. Preserve the executed script and receipt unchanged; future attempts must correct that metadata field. This mistake does not change npm's failed outcome.
