# Native bridge source investigation (source only)

This is separate from the completed still-metadata decoder. Do not change that decoder or execute its tests while the parent's full V4 gate holds CPU.

Inspect the actual locked SDK55 Walkthu mobile source and cached SDK57 lab source separately. Identify a same-session Android CameraX/Camera2 native extension and the smallest optional native pose API path, with exact unavailable fields left unknown. Inspect Windows native capture capability and the absence/presence of an actual app target. Do not create a product module or promise it can be added to stock Expo Go by an update.

Free primary-source acquisition only: at most 12 HTTP requests, 256 KiB per body and 1 MiB aggregate; redirects count as requests, no retries, no package/tool installation. Store source bodies externally under `/tmp/walkthu-native-bridge-sources`; record URL, observed SHA256, bytes and revision where available. Reuse cached licensed source first. An observed source digest is not an installed-device binary attestation. Current upstream source may differ from CameraX 1.5.1 and must be labeled accordingly.

No camera capture, EXIF/photo processing, customer material, source imports, tests, syntax checks, native compiler, browser, replay, deployment or dependency acquisition is authorized during this source stage. A separate small external test supervisor may be prepared but not executed. Any later compile must have its own tool/license/download/build budget and parent CPU release.
