# Frozen mechanical compatibility amendment 1

Before retry, retain failed attempt1: compile2 Clang rejects four redundant
`template` disambiguators on non-template runtime-size Eigen calls in
`linearization_abs_qr.cpp` (three `.template block(` and one
`.template segment(`). Remove only those four keywords in a verified external
copy. Operands, order, ranges, dimensions and equations remain byte-identical
otherwise. Hash the full updated unified patch before retry. No data read or
threshold/calibration/parity change.

Attempt1 recorded267.240052905996s, including the priority orchestration pause.
A handoff race allowed the next child to launch before the orchestrator stopped;
possible overlap with the core's43s native rebuild is retained as uncertainty.
Do not claim universal compiler nonoverlap. Future handoffs occur only after an
attempt exits and all its child compiler PIDs are absent.

The original900s wall deadline is anchored conservatively to the initial build
stdout log's birth time, including SDK preflight, all pauses and amendment work.
It is not reset by retry. Preserve exact verified unit0/1 objects: validate old
preparation manifest hash, every old C++/shim/header hash, all original source and
dependency pins, old object input identities and object bytes. Migrate identity
only after those checks. The new QR unit is compiled separately; no expensive
unchanged source is rebuilt. All prior outcomes/logs/freezes remain in build
history. Remaining stages must stay inside that original deadline.
