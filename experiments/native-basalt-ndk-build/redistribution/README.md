# Native Basalt redistribution materials

This directory contains the actual byte-exact notice/license texts for the declared library components, including Basalt and basalt-headers BSD-3-Clause, original MIT wrappers, FAST, Eigen MPL2/additional notices, Sophus/fmt/json/magic_enum/cereal and embedded cereal notices, plus both full cached NDK NOTICE files covering Android/LLVM/libc++/libc++abi/compiler-rt/libunwind as applicable. No numerical source, archive, model or binary is copied here.

Ship this entire directory with the new.so and selected C++runtime in accessible accompanying materials; retain component copyright/disclaimer text. `SOURCE-AVAILABILITY.json` supplies exact source revisions/archive hashes and an Eigen covered-source availability notice. Retain file-level notices and provide corresponding modified MPL-covered source if changes are made. Original wrapper MIT licensing does not replace these obligations.

The bundle is prepared for the declared22-TU/14-math685c source plan. Its actual library/build-receipt fields remain null until that build succeeds. Before publishing a binary, reconcile the actual-M/.d header/source union and link map against the declared components, including nested/per-file notices; resolve any new dependency. Then bind this bundle manifest SHA to the actualnew.so, buildreceipt and exact packagedruntime/strip transformation. This is a concrete prepared notice payload, not a claim that an unexecuted link or future APK has already met every distribution obligation.

Full NDK compiler/SDK executable redistribution is outside this artifact. Android system libraries are supplied by the platform; their API stubs are not packaged as app runtime binaries. No stock TBB/OpenCV/GoogleTest or dataset is linked/distributed by the declared target. If the actual link contradicts that source declaration, stop and update the closure rather than dropping its notices.

The byte-integrity record verifies every notice against its original cache file. Git whitespace checking reports original trailing whitespace/CRLF in upstream texts; those exact bytes are preserved intentionally and the actual warning log is retained.
