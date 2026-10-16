# Optional phone camera v0.4 publication

The default-off camera implementation and lifecycle/status follow-up are committed
in `105a085` (isolated source commits `b7cb293` and `0fd6177`). Source, dependency,
canonical frontend and exported-file hashes match the final implementation
manifest. Independent review passed the stale-callback proof and the final status
contract; the parent reran all **19 recorder and 18 camera tests**, with no failure.

The exact final iPhone export is plain JavaScript, 647 modules and 1,033,315 bytes,
SHA-256 `2a3af4726ac5577f990e4ae3e4cf86aca0eae698dc764d69be96006eb989b49a`.
The publisher adds 6,379 bytes of original MIT and required JSfeat/historical
BSD/Intel notice comments, because minification can remove source comments.
The served bundle is 1,039,694 bytes, SHA-256
`19a4f19b1ad117cd196b30e3d6c0b20ff0d66a16898da9dc3dacfea15cbecf94`.
The suffix hashes exactly to the original export and `node --check` passes;
only license comments are prepended, with no runtime code change.
It is not a native build or physical Expo Go execution. The dedicated lab's
runtime, scope, backend, access/capacity, normal recorder controls and default-off
camera behavior remain unchanged. New explicit camera status observations carry
receipt-only clocks; permission granted means warming, never a position.

The published static release is version 0.4.0, update
`3f1b22ba-3f0b-402c-8282-ff31fd51f003`. It keeps the stable experience
`exps://walkthu-phone-lab.vercel.app/manifest.json`. The generated QR is byte-
identical to the currently published PNG, SHA-256
`dbe98e9d77810e35ac92e44c7f329077c57bdada956d78a6c4c97226e1467daa`.
The previously published compatible launch bundle was downloaded anonymously from
this same origin, bounded to 2 MiB, hash-verified and retained alongside the new
bundle so an older fetched manifest can still load. The closed six-file static
payload is 2,022,494 bytes; no source tree, recording, camera image or customer
document is included.

Publication completed on 2026-10-16. Dedicated lab deployment
`dpl_GiiXMTYBwTcvNkKtp8RcFZhnknbU` reached **READY**, target production,
project `prj_DCBe23PEJ715PUmqNo5AOFhEcMGk`. The stable site is
https://walkthu-phone-lab.vercel.app. Public manifest HTTP 200 confirmed protocol
0, no-store, the exact update/version and unchanged runtime/scope. New bundle,
landing page, QR and retained v0.3 bundle returned HTTP 200 and matched local
SHA-256 byte-for-byte. No parent application or Survey deployment was published.

[Exact public deployment and HTTP evidence](phone-camera-release/http-verification.json)
SHA-256: `fac5e32cb6516c837e8b5633f82355d873f975b37546b325116f2f1821aa85c7`.
The [19-test recorder log](phone-camera-release/recorder-tests.log) and
[18-test camera log](phone-camera-release/camera-tests.log) are retained.
The build and HTTP checks establish distributed JavaScript/assets, not physical
Expo Go capture. No token, Mac, manual install, restart, paid native build,
new owner walk or new QR was required. Updates load when reopening/reloading;
they are not forced into an active recording.

The shared native recording decoder is exported and its local aggregate audit
CLI now loads the camera leaf through a closed dependency list. The CLI accepts
an explicit evidence class instead of mislabelling authored fixtures as private
phone evidence. A recording produced with the actual native status builder and
recorder (off, denied, failed plus one accelerometer event) passes the actual
TypeScript adapter: **4/4 accepted**, three camera candidates and four signal
status events, zero pose or native acquisition mappings. Only its
[aggregate output](phone-camera-release/synthetic-adapter-aggregate.json) is saved.
No private trace was reread. Camera images/tracks/calibration remain absent.

Local exports/fake GL tests do not qualify camera freshness, acquisition timing,
calibration, battery cost, physical up/floor or walking accuracy. The reliable
cross-device Goal remains unfinished; calibrated causal estimator integration
continues independently of new owner tests.

Independent CLI review also found aggregate integer overflow across individually
safe read counters. The sum now uses exact integer arithmetic, keeps the legacy
numeric total null when unsafe, and emits an exact decimal count plus overflow
state. Three authored epochs require total `27021597764222970`; the retained
[aggregate regression](phone-camera-release/counter-overflow-aggregate.json)
preserves it exactly instead of rounding. These extreme counters are authored
boundary evidence, not physical sensor readings.

Verbatim npm logs retain their final blank lines; staged diff checking reports
only those terminal-log EOF whitespace lines. Source changes pass diff checking
when these captured `.log` files are excluded. Log bytes and manifest hashes are
preserved rather than silently normalised.

Parent `verify:lint` passed lint and 228 shared tests, then observed three
unchanged authorization PostgreSQL timeouts (54.597-second suite). The owned
process tree was stopped with exit 143 to release CPU for the measured fixture
repair, preserving [the full output](phone-camera-release/verify-lint-interrupted.log).
No completed web/mobile/bundle/production-build or full-app pass is claimed.
[Independent release/adapter review](phone-camera-release/independent-audit.json)
passed after the counter fix; the exact native pipeline authored fixture accepted
5/5 events, with three pixel summaries, two statuses and zero pose/mappings.
