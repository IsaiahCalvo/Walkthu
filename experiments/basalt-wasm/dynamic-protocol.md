# Frozen authored angular-dynamics follow-up

This additive stage includes the exact original `component.cpp` unchanged and
adds only access to the actual predicted rotation matrix. It does not change
upstream Basalt/Eigen/Sophus equations. No camera, dataset, GT, phone sensor,
calibration or walking-direction claim. No new tools/downloads.

Before compilation freeze the exact original wrapper, five cases and checker in
a commit. Use the previously verified SDK27/external caches, serial compilation
only after the core compiler lane is free, total <=600s with process-group kill.
Keep compiled binaries/native vectors outside Git. New outputs go to a new
external directory; original successful component/results remain intact.

All cases: origin1234567890123456789ns,200 samples×5000000ns (1s), zero biases,
known authored gravity(0,0,-9.81), same authored frame/epoch/covariances as the
original wrapper. Expected final watermark1234567891123456789 exact text.

| Case | Constant gyro (rad/s) | Body specific force | Analytic result |
| --- | --- | --- | --- |
| positive yaw | (0,0,pi/2) | (0,0,9.81) | Rz(pi/2), zero p/v |
| negative yaw | (0,0,-pi/2) | (0,0,9.81) | Rz(-pi/2), zero p/v |
| roll/free fall | (pi/2,0,0) | (0,0,0) | Rx(pi/2), pz=-4.905,vz=-9.81 |
| ordered mixed axes/free fall | first100 samples(pi,0,0), next100(0,pi,0) | (0,0,0) | Rx(pi/2)Ry(pi/2), same free fall |
| yaw plus acceleration | (0,0,pi/2) | (2,0,9.81) | Rz(pi/2), continuous circular acceleration below |

Last case with w=pi/2,T=1: vx=2sin(wT)/w,
vy=2(1-cos(wT))/w,px=2(1-cos(wT))/w²,
py=2(T/w-sin(wT)/w²). The unchanged upstream midpoint quadrature has finite-step
error against this continuous analytic solution, so fixed p/v tolerance is2e-5;
all other cases p/v tolerance1e-9. Rotation entry tolerance1e-10, native/WASM
parity1e-10 for every value, orthogonality/determinant tolerance1e-10. Source-time
watermark must match exactly; rotation indexbounds/reset/new-input/poison must
hide stale values. Retain failures without changing parameters to make them pass.

Run native reference and actual Node WASI/browser WASM independently from the
same frozen authored cases. One cloud browser invocation <=60s, offline, no
camera permission, module delivered as base64 rather than a multi-million-entry
JSON number array. Preserve runtime/source/binary/input hashes, actual counts,
maximum analytic/cross-runtime errors and caller timeout state via checked
runner. No claim of WKWebView/Go/physical IMU/carry/full VIO qualification.

Pre-compilation amendment: independent source review offfc01c1 found the
additive cached rotation could be unlocked stale by original native `bp_predict`
after reset/new input. That symbol is deliberately absent from WASM exports, so
this was not an observed browser-path defect. Remove the separate cache entirely:
the guarded rotation getter recomputes actual unchanged upstream prediction from
the current serial measurement. Add30 native-only original-ABI/reset/new-input
checks (five repetitions of six checks), bringing native1140; Node/browser1185
unchanged. Preserve the historical preflight artifact/counts rather than rewrite
them; freeze this amendment before compiling either target.
