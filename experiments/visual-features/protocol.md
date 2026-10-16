# Fixed visual-feature frontend protocol v1

Declared before this module's authored image tests or any real dataset imagery.
This stage emits pixel correspondences and quality diagnostics only: no metric
pose, signed walking heading, walking classification or camera/IMU synchronization.

Use original wrapper logic around JSfeat commit
4c7b336bbeeb26e6cd4cdf3c7d414abe273846f3: core structures/cache, imgproc,
FAST corners and pyramidal Lucas–Kanade. Preserve untouched selected source
comments, root MIT and corresponding historical OpenCV BSD notices. No model,
training data, GPU/native build or WebAssembly dependency.

Fixed resource/method constants (not phone hardware specifications): input dimensions
64–640 by 64–480, maximum 307,200 pixels; maximum 80 features; FAST threshold 20;
12 pixel border; greedy score-ranked 8 pixel minimumspacing; 3 pyramid levels;
LK 15 pixel window, 30 iterations, epsilon .01, minimum eigenvalue .0001;
forward/backward error <= 1 pixel; keep >= 8 tracks and >= .50 previous features;
receipt-clock gap > 250 ms invalidates history. No post-result parameter changes.
RGBA input is converted by genuine upstream grayscale; gray8 is copied. Strided
input is packed row by row. Pyramid level zero is explicitly filled. Source frame,
epoch, image transform, dimensions or clock domain/unit changes reset.
Rollback/non-increasing receipt time, optional clock rollback, invalid pixels,
source contract failure, gaps and failed feature quality clear retained features.
State is bounded to one previous pyramid, gray image, capped points and current
clock/identity watermarks; no replay history or unbounded per-epoch maps.

Native acquisition clock/frame ID may be absent. Preserve separate receipt,
presentation/media/capture clocks as supplied. Do not fabricate native IDs,
acquisition, clock mapping, confidence or physical movement from presentation FPS.
Same pixels with unknown native identity cannot establish capture freshness:
return unknown and clear features. Different source-reported native frame IDs
allow a zero-pixel-flow observation without calling the user stationary.
Repeated native ID or source clock rollback fails unknown. Fresh-looking pixels
without native ID may yield tracks but acquisition/frame freshness staysunknown.

Authored controls: textured translation, rotation, exposure change, static images
with explicit distinct native IDs; repeated pixels with missing or repeated native ID;
textureless/occluded frames; strided RGBA conversion; invalid sizes/data/clocks;
epoch/frame/transform/dimension changes; gaps; prefix immutability. Report counts
and pixel-control residuals only. Separate accepted/lost coverage from accuracy.
Any optional real RGB replay must name exact source/images/hash selection before
execution and may report track counts/loss only, not camera or user pose accuracy.
