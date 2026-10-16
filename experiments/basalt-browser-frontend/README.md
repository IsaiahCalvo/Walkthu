# Actual Basalt frontend: source-only browser feasibility

No compiler, sensor replay, pixel decoding or authored image generation was run.
The actual native specialization is FrameToFrameOpticalFlow<float,Pattern51>,
instantiated in the existing public driver together with original keypoints.cpp.
It is not contained in the headless VIO archive. Read the separate source report
and next-task.md before any future build or data attempt.

prepare.py verifies pinned clean original source/header trees and generates an
external-only header removing thread start/join. Entire processFrame, tracking,
point replenishment and filtering bytes remain exact. Three cheap Python source
controls pass. probe.cpp/CMakeLists.txt are an UNCOMPILED native parity recipe,
not proof of compilation, frontend equivalence or browser functionality.

```sh
/workspace/scratch/rgbd-odometry-venv/bin/python -m unittest discover -s experiments/basalt-browser-frontend -p 'test_*.py'
/workspace/scratch/rgbd-odometry-venv/bin/python experiments/basalt-browser-frontend/prepare.py
```

The concrete browser blocker is original detectKeypoints→cv::FAST. Only cached
native OpenCV4.10 ELF and headers exist; exact FAST source/WASM closure has not
been acquired. No replacement detector, dependency install/download, app change,
root reactor edit, public diagnostic or browser/phone qualification is included.
Wrappers are MIT; original Basalt/headers BSD3 notices remain in included and
prepared source. Existing native OpenCV closure remains local/undistributed.

A later source-closure amendment acquired26 matching primary Debian files
(598,653B) under frozen caps. Actual FAST16/makeOffsets/cornerScore16 functions
and Basalt detector bodies are mechanically extracted into external TUs, with
an explicit bounded image/storage adapter. This removes the missing detector
source blocker; native parity and WASM compilation remain unproven. Read
native-method.md for frozen seven-job native checks. native_parity.py provides
freeze/build/run actions; ONLY freeze/source controls have been invoked here.
Build/run require independent review and parent CPU release. No public replay.
