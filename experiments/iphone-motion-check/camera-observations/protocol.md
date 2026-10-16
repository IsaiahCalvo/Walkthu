# Optional Expo camera observation integration v1

Default off. Starting/pausing the walking test never requests camera permission.
The camera toggle is available only while the existing test is running in the
foreground. Stop/background/unmount/denial invalidates permission/setup tokens,
unmounts camera/GL and releases textures, buffers and scheduling. It never calls
walking/audio pause controls. No images, pixel arrays or feature coordinates are
written to recordings, disk, uploads or journals.

Use the existing canonical JSfeat frontend unchanged. Source timestamps/native
frame identity/intrinsics/extrinsics/physical orientation remain unknown. GL
readPixels starts at bottom-left; explicitly flip rows into top-down image
storage and retain that pixel-transform contract. Do not infer actual sensor
orientation or native camera-to-IMU synchronization from that operation.

Fixed implementation budget: 160 by 120 RGBA readback, at most 8 read attempts
per second, at most one scheduled/read/frontend operation, summaries at most
once per second. This is a CPU/memory policy, not measured native capture rate.
Unknown or repeated pixels must not be promoted to fresh hardware captures.
Genuine CameraView/GLView camera texture, shader draw, framebuffer and readPixels
must be used; fake GL tests exercise that native boundary without claiming real
phone execution. Source/frontend tests and a plain-JS iOS export precede review.
No publishing, native build, manifest/permission-config edit or QR change.
