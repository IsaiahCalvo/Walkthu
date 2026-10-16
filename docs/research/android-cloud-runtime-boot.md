# Actual cloud TCG execution: boot unverified at deadline

The selected official emulator **actually ran without KVM** on reserved CPU2,
using software llvmpipe/Lavapipe graphics and a480×800 display. The fixed600s
cumulative boot phase expired while adb TCP handshakes timed out and property
queries reported `device offline`. **Android boot, guest API/ABI and WebView
remain UNKNOWN.** This does not prove the guest never booted or that software
emulation is universally impossible. Smoke/app installation was not reached.

All four attempts and their original receipts/logs are retained in the JSON:

| Attempt | Actual result | Outer elapsed lower bound |
|---|---|---:|
| first | Dedicated adb server accidentally received incompatible `-P` and `-L`; fixed server-only argv |4.286326s|
| adb-fixed | Selected adb does not accept a hostname in its listening socket; changed `-L tcp:127.0.0.1:5039` to `-L tcp:5039` inside isolated namespace |3.005108s|
| listener-fixed | Emulator enforced real image minima:2560MiB RAM/6GiB logical userdata; original tmpfs capacity failed its7.373GB admission check |4.364172s|
| sparse-avd | Isolated8GiB-capacity tmpfs admitted sparse userdata; actual software graphics initialized; adb transport remained offline until deadline |590.403936s|

The namespace-only mount probe cost0.083154s. The first three costs plus that
probe were charged as11.738760s against the original600s phase. The fourth phase
received588.261240s, followed by owned cleanup/publication. Summed outer costs
plus probe are602.142696s; the extra is cleanup/publication, not a reset or a
completed boot. No additional boot was launched after this failure.

The emulator source explicitly imposes6GiB first-setup userdata for API≥24
(`main.cpp` lines2424–2468, exact primary URL/body hash in JSON). A namespace-local
8GiB tmpfs satisfied logical capacity without allocating8GiB. Actual owned
allocated bytes before exit were**509,931,520**, below the1GiB monitored bound;
the userdata logical size was6GiB. The actual requested RAM was updated to the
observed2560MiB minimum; the initial2GiB request must not be reported as honored.
The per-file OS bound became8GiB logical, while allocated-directory accounting
remained a monitored1GiB cap, not an atomic filesystem quota.

OOM/kill counters stayed0. Memory-limit/reclaim events increased0→11317 while
parent native compilation and full checks shared the cgroup, so resource pressure
was real. The final guard observed17,063,133,184 bytes total current and
12,126,277,632 bytes anon+shmem+kernel estimate. Neither is an exclusive guest
RSS or performance measurement. The earlier15GiB-total-current guard was
corrected before this attempt to avoid treating reclaimable cache as mandatory
memory; actual OOM increments still stop the owned runtime.

The initial adb missing-key warnings preceded generation of run-local private
and public companion files (existence observed; **private key files never read; the SDK-printed synthetic public-key line is
redacted from published logs**). Later evidence is TCP timeout/offline, without an unauthorized or
auth-dialog response. Authentication is a candidate, not an established cause.
The primary source forwards `-skip-adb-auth`; a later isolated diagnostic can
check selected-binary acceptance and add `-show-kernel` to separate transport
failure from kernel/userspace progress. That requires a new finite task after
this failed chain; it cannot silently extend these600s.

All inner/outer cleanup errors are null; owned leaders exited and adopted
children were reaped. A final targeted listing found no actual owned runtime
process. The ephemeral AVD mount vanished with its namespace; extracted SDK/image
and external logs remain. SDK logs also reported a crashdata location under
`/tmp/android-agent`, outside our allocated-directory accounting; no customer
data existed and the namespace had no external interface. No global HOME,
host adb server, kernel or host network configuration was changed.

The exact-source cleanup fix had one actual failed child-control attempt because
this kernel lacks `/proc/thread-self/children`; a measured native `ps --ppid`
fallback then killed/reaped a real adopted child. Those controls and failure are
preserved separately. Config test expectations now reflect the observed API35
minima and were not rerun after this runtime; older passes remain scoped to their
recorded sources.

No app, offline Worker/WASM pipeline, camera, native sensor clock, physical
position, floor, heading or tracking accuracy was qualified. The next useful
self-test is kernel/auth transport diagnosis under an explicitly new budget,
preferably after native assembly/full checks release their reclaim pressure,
then an intentional x86_64 APK once an actual guest shell is available.
