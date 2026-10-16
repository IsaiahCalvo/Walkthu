# Native plan viewer entry

CaptureScreen now opens the actual authenticated plan viewer, including existing
page links and native tracking controls. Its configured HTTPS origin and current
walkthrough owner/data ID are independent of the signed-in mobile account scope.
Changing accounts/walkthroughs or backgrounding closes the host. Equipment/floor
selection never creates a physical fix. Closing the viewer leaves audio recording
independent. Native source permission/start remains explicit inside the viewer.

Photo/video admission now calls the synchronous native broker before mounting.
A closing/unknown native owner refuses the mount with a retry message. A software
modal close does not certify hardware release. Old builds lacking this optional
module retain their ordinary media path; no ARCore capability is invented.

All16 actual component composition tests pass with authored native seams. Full
mobile types also pass after correcting an invalid style key; exact scope and
setup/type failures are retained in summary.json. The final same-type walkthrough
owner selection is covered by the16-test run; final full project verification is
still pending. These are software integration checks, not an installed-phone,
physical camera callback or positioning accuracy result.

Next: verify the test-variant loopback-only network policy through actual prebuild,
complete the real local APK and the local Worker asset/processor path, then run
full verify:lint on the integrated application. Stable Expo Go lab/QR unchanged.
