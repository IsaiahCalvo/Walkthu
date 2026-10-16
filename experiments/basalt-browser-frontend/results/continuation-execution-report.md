# Actual exact-cache continuation: linked, closure rejected

The one authorized continuation completed all five remaining compilations and two links. The compiler child exited0 after131.149373s; the controller exited1 after137.044632s inside the180s inclusive cap because an actual consumed dependency was not predeclared. The original failed attempt's176.672619516 measured child seconds remain charged and its receipt is unchanged. No configure, regeneration, rebuild of preserved inputs, source repair, compiler retry or budget reset occurred.

All four target binaries now exist. Their loaded file counts are21(threaded),21(direct),17(scalar),21(detector comparison); Ninja reports no remaining work. Full actual metadata contains953 compile/link/loaded dependency files. The original source/tool/runtime pins and preserved cache still match. Compiled binary/object bytes and generated upstream detector source remain external; publication contains only hashes, sizes, sanitized ELF dependency metadata and derived limits. No target main or authored comparison job ran.

The real missing predeclaration is /lib/x86_64-linux-gnu/libtbb.so.12,268800 bytes,SHA256134b73cd640bf9ae6b8b7e266332a421bd19f892ce428032b4c173eefeecde0c. The detector comparison ELF has no direct TBB NEEDED entry; its OpenCV dependency resolves the system TBB, whereas the three frontend executables directly load the cached TBB. This hash is a post-compilation discovery, never a retroactive pre-pin.

A separate checker defect was identified during complete metadata review: scalar_fast.cpp.o was already explicitly pinned in preserved_cache_sha256, but the compiled-closure validator's known-map omits that cache map. It would reject this genuinely predeclared object too. The derived closure review distinguishes that lookup omission from the real system-TBB predeclaration miss. Neither source nor failure receipt was changed after this outcome.

All seven authored runtime jobs remain unexecuted and native-qualified positions remain0. No actual binary seal or passed independent runtime admission exists. The prepared runtime controller correctly rejects this failed stage; the presence of four binaries is insufficient. Any future post-compilation closure supplement/admission needs explicit source review and authorization, preserving this failure. A repeat compiler attempt is not implied.

The controller exited and an independent recorded-group plus lane-path process scan found no owned processes and0live workers. CPU was explicitly released. External retained artifacts total4887969 bytes, below the128MiB post-exit cap; no transient aggregate quota claim is made. Post-terminal full closure inventory/review is separate metadata work, not included in the earlier137.044632s measured stage receipt. No public images/rows, WASM, app/phone tracking or sensor qualification occurred.

Independent actual-evidence audit is pending; source preflight is historical and does not admit these binaries for runtime.
