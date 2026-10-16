The original4dd06290 APK wrapper has three release blockers: cached generated
module outputs are treated as dirty source; final publication can cross the
whole cap while returning success; and an inherited SDK fingerprint override
can bypass fresh calculation. The review also found phase identity work outside
its phase check and deadline-terminated children accepted if they exit0. These
findings concern the orchestration source, not APK/device behavior.

`controls.py` preserves the original source counterexamples against immutable
Git4dd062907ecd8df7c6a4c9fae5d9e236845740c1. Its actual read-only Git operation
found631 preserved untracked generated files. Exact extracted final-publication
AST returned0 at a fake1590.2s; extracted prebuild AST accepted181s against180s.
The same-byte loader positive/drift control passed. This is not a1590s run.

Original references are run.py:78–79 (generated-file rejection),64/170–173
(clock/publication),88 (inherited environment),128–135 (prebuild tail),99–114
(deadline termination). Installed SDK createFingerprintForBuildAsync.js:39–49
uses EXPO_UPDATES_FINGERPRINT_OVERRIDE directly, skipping calculation; its
workflow override is also inherited. No actual environment values were read or
published. The original template was explicitly unreleased; its null hashes and
incomplete inventories were not mistaken for completed admission.

The bounded patch changes only the wrapper. It exempts untracked descendants of
the four exact preserved module android/build directories, retains all tracked
change rejection, starts the clock before plan/helper loading, rejects both SDK
overrides in inherited and declared environments, counts post-command phase work,
and rejects forced termination even with exit0. The whole1590s and original phase
caps, commands, assets, source inventories and generated Android behavior remain
unchanged. Receipt publication fsyncs its file. Monitoring stays live through
cleanup and the first final publication, then takes an explicit final sample;
the compact final receipt and mandatory terminal are subsequently published.
Sampling remains best effort, not a continuous resource guarantee.

Admission MUST require all three: a passing final receipt, passing mandatory
`walkthu-generic-native-apk-terminal/v1` stdout, and process exit0. The terminal
hashes the final receipt and observes elapsed time after publication; a receipt
alone is a lower bound and cannot establish whole-cap success. A late final write,
remaining owned child, signal/resource abort or publication-cap overrun fails the
terminal/return. These are cooperative bounded-operation checks, not an OS quota
or independent watchdog against a blocked filesystem operation.

Fifteen fixed-source controls passed, including actual cached-tree status,
temporary real Git fixtures for exact/fifth/unexpected/tracked cases, all four
override origins, fake late publication, cleanup/abort, phase-tail bounds and an
actual command-function fake child exiting0 on TERM. One earlier authored-control
attempt failed because its fake subprocess omitted STDOUT; that fixture failure
is retained. No wrapper main, prebuild, Gradle, SDK utility, APK inspection, guest,
full application gate, package installation or native runtime executed.

The build/inspection source was read: existing helpers verify all three asset
namespaces, one ABI, packaged configuration, source before/after, owned cleanup,
one fresh Updates task marker and generated/packaged identity. The extra SDK
calculation and0444 independent byte-verified copy remain appropriate prospective
checks. These checks do not prove native module invocation or guest success.
Before release the owner must still bind the actual final Native checkout,
complete tool/transitive-helper and source inventories, three asset byte maps,
and preserved aliases; no released final plan or fresh body admission is claimed.
