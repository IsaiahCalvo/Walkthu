# Auxiliary IDs across request restart

The actual provider Stop→Start path creates a new decoder while preserving the
viewer engine/web session. Its previous webSessionId+local-sequence event IDs
collided with the prior request. The RED control starts the actual provider twice,
delivers valid separately owned native batches, and records `[true,false]` from
actual core acceptance instead of `[true,true]`. Both raw batches still journal;
this bug did not authorize a pose or pressure-height mapping.

Each decoder now receives a fresh monotone journal namespace from this module's
browser-realm lifetime. Native/request/session identity stays exact in the raw
envelope and continues to be independently validated. It is not concatenated,
truncated, reinterpreted as a clock, or used as physical authority in journal IDs.
Namespace and batch counters refuse malformed/exhausted safe integers; exhaustion
leaves auxiliary unknown/closed without a VIO retirement. The largest formatted
pressure ID is below256 characters, even with256-character request/session IDs.
A full page reload also replaces the live engine; archived records never restore
an old engine or namespace authority.

RED failed as intended in8.384s with strict cleanup. An unrelated sparse-runner
input error happened before any child and is retained separately. The first GREEN
attempt then refused before child because overlay free67,383,296B was below the
unchanged128MiB reserve. That refusal remains unchanged. The next types-first attempt caught only the new
test's use of ES2023 Array.findLast against the existing ES2022 library. The
fixture now uses reverse().find; no target/library or runtime was weakened.
Actual final GREEN passed33.172306s/180: scoped ES2017 browser types17.087321s,
48 provider/decoder controls5.166912s and scoped lint9.424153s. The real repeated
Start path now yields `[true,true]`, distinct event IDs and two retained raw batches
in the same actual engine. Maximum-length raw owner IDs remain exact, both counter
bounds are exercised, unmapped pressure/pose stay null and VIO remains active.
Source guards held; fresh OOM deltas zero; all owned processes/groups absent.
The missing-pages lint warning from this scoped root-directory invocation remains
in its exit0 log. CPU2 was shared/contended; no latency/quiet-host claim is made.
No app defaults, native module/assets, source clocks, pose channel, geometry/core
math, archive caps, panel/readiness copy, or generic worker is changed here.
