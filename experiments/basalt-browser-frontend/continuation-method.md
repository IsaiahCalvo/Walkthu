# Separate exact-cache native continuation, source preparation only

The first reviewed attempt remains failed: configuration0.840842s and
compilation175.831777s, measured child sum176.672620s. This is historical time,
never overwritten, reset or described as a successful180s build. No authored
parity job ran. The original source freeze, method, failed receipts and partial
publication remain immutable inputs.

One separately authorized continuation may use the existing cache, without a
new CMake configure, source extraction, regeneration, changed flags, backend
rebuild or detector/algorithm edits. Source-only Ninja dry-run currently shows
exactly seven remaining actions: five compilation units (scalar frontend
probe, its original Basalt detector entry, comparison probe, native extracted
detector, scalar extracted detector) and two links (scalar frontend and detector
comparison). Threaded/direct frontend objects/binaries and scalar FAST object
must remain byte-identical. Any extra/replaced action, rebuild of a completed
input or regeneration fails before compiler spawn. The complete action strings
are frozen, not just their count. A single exclusive continuation claim is
consumed before verification; no retry or hidden fresh build is permitted.

The new attempt has its own180s inclusive deadline, with prior time still
charged and reported alongside it. Source verification, dry-run, compile,
cleanup, end hashes and actual dependency closure are within that deadline.
Twenty seconds are reserved inside180s for final verification; the compilation
child receives only the remaining time less that reserve, and the existing
helper additionally reserves4s inside its child allowance for TERM/KILL cleanup.
Hashing checks the deadline per1MiB chunk; metadata introspection has bounded
timeouts. A late verification or changed/unpinned input fails, with failed
receipts/artifacts retained; failure publication overhead is separately visible.
No extension of the original attempt or resetting its175.832s compile time.

Before continuation, pin every existing cache file; preserve all existing files
except Ninja's mutable dependency/log databases after the attempt. Pin observed
completed compile/link dependencies (actual system headers, startup objects,
linker scripts and archives), the selected complete C++14/compiler-header,
glibc bits/sys/Linux/asm header roots and top-level public C headers. The original
4,837 selected inputs and207 original runtime leaves still verify. Pin genuine
compiler frontend/collect2/LTO wrapper/assembler/linker and each tool's loaded
ELF closure, plus actual partial frontend loaded closure. This is a selected
source/tool closure, not an attestation of the whole operating system.

After continuation, Ninja must report no work. All newly observed dependencies
must match the predeclared source/header/object/library closure; only the five
declared produced objects are treated as outputs. A previously unpinned header
or runtime dependency fails the attempt. The four complete binaries and loaded
closures must be hashed and independently reviewed before any authored job.
Disk checks reuse the original128MiB admission/post-child/publication policy
and32MiB per-file hard cap. Aggregate usage can transiently exceed128MiB during
a child because there is no filesystem quota; it must fail after exit, with all
artifacts retained. No transient-bound claim is made.

The unchanged original seven-job/30s runtime method remains unspent and
mandatory: six full ordered ID/affine outputs must be byte-identical and the
complete detector matrix must pass. The continuation tool implements only
source freeze/verification and the separately authorized build; it deliberately
cannot launch a subset or bypass independent compiled-closure admission.
The original runtime runner still rejects its preserved failed original build
receipt. A separately reviewed admission amendment will be needed to connect a
successful, independently audited continuation receipt to those same seven
jobs; no runtime is implicitly authorized here.

Commands currently allowed are `continuation.py freeze` and
`continuation.py verify`, plus temporary-file/mocked-child Python controls.
`continuation.py build` requires independent source review and a new explicit
parent CPU release. No compiler, authored pixels, public sensor replay, WASM,
canonical frontend or actual app changes are part of this preparation.

Source-only runtime-admission/deadline amendment, before continuation compile:
Preserve the4568b997 source freeze as results/pre-runtime-admission-continuation-freeze.json. The inherited original Git rev-parse/status checks now run through the continuation's bounded metadata adapter, with timeout=min(5s, remaining inclusive deadline), followed by a deadline recheck. A timed-out Git query fails the stage; hashing and Git adapters restore original module bindings in finally. The original native source/gate is unchanged. The new runtime-admission-method.md/controller prepare the future seven-job admission separately; no actual binary freeze exists until all four complete binaries receive independent closure review.
