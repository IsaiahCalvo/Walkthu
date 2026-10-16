# Optional phone camera release preparation

The default-off camera implementation and lifecycle/status follow-up are committed
in `105a085` (isolated source commits `b7cb293` and `0fd6177`). Source, dependency,
canonical frontend and exported-file hashes match the final implementation
manifest. Independent review passed the stale-callback proof and the final status
contract; the parent reran all **19 recorder and 18 camera tests**, with no failure.

The exact final iPhone export is plain JavaScript, 647 modules and 1,033,315 bytes,
SHA-256 `2a3af4726ac5577f990e4ae3e4cf86aca0eae698dc764d69be96006eb989b49a`.
It is not a native build or physical Expo Go execution. The dedicated lab's
runtime, scope, backend, access/capacity, normal recorder controls and default-off
camera behavior remain unchanged. New explicit camera status observations carry
receipt-only clocks; permission granted means warming, never a position.

The prepared static release is version 0.4.0, update
`7b255800-387d-45f1-b05d-b4cc75fd8c11`. It keeps the stable experience
`exps://walkthu-phone-lab.vercel.app/manifest.json`. The generated QR is byte-
identical to the currently published PNG, SHA-256
`dbe98e9d77810e35ac92e44c7f329077c57bdada956d78a6c4c97226e1467daa`.
The previously published compatible launch bundle was downloaded anonymously from
this same origin, bounded to 2 MiB, hash-verified and retained alongside the new
bundle so an older fetched manifest can still load. The closed six-file static
payload is 2,016,115 bytes; no source tree, recording, camera image or customer
document is included.

Publication and live HTTP verification are still pending at this preparation
checkpoint. Use only the dedicated existing `walkthu-phone-lab` project, never
the parent application or Survey. No token, Mac, manual install, restart, paid
native build, new owner walk, or new QR is required. Local exports/fake GL tests
do not qualify camera freshness, acquisition timing, calibration, battery cost,
physical up/floor or walking accuracy.
