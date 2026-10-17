The new88c package passed actual Chromium string-bridge/URL-Worker admission
controls: nonzero62/36 history at240, legacy zero at160, and post-retention62→63
loss at160. All three independently matched RN/Worker evidence, completed one
real frame and confirmed actual ABI disposal and Worker termination. Init times
were1861/677/695ms; frame times374.179/208.215/198.803ms; UI heartbeat maxima
60.4/45.1/47.7ms. The source clocks in these branch controls were scripted authored
values, so this proves software admission/lifetime, not real-time camera cadence.

The subsequent fixed three-case wall-time experiment FAILED in9.878674s/180.
All307source/tool/asset pins held, OOM stayed0, and all owned groups were absent.
The two ordinary schedules each completed one real Worker frame, then retired:
diagnostic160 hit the camera-gap guard (maximum published gap296.119ms), while
tracking240 hit the128raw synchronizer cap (maximum published camera gap257.254ms
was also recorded). The held case completed zero admitted frames: a retained IMU
clock-gap failure retired it before its pending Worker result arrived, so the
450ms hold was never reached. No ordinary case reached its full five seconds or
ten completed frames. No held-case causal success is claimed.

The complete150scheduled-camera denominator is retained:48actual observed
opportunities and102future unexecuted after retirement. Production lasted
1.916/1.809/.986s; achieved per-sensor callback rates were approximately164.5/150.7/
157.0Hz against requested200Hz. Missed timer callbacks were not backfilled.
Withdrawal, ABI/source/Worker/context/browser/server cleanup all completed.
Raw authored traces, image packets, source clocks and context tokens remain
external with exact byte hashes in the inventory. These are development cloud
software results; no Android acquisition, target phone rate, calibrated accuracy,
metric position or automatic provider recovery is established. The original
104e failure is preserved separately, and no production timing gate was relaxed.
