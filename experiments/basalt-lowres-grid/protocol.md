# Versioned lowres grid-density configuration experiment

Freeze before this variant's output/error access; room1 is already known regression
input. Original public five-case results/config/runtime, and separate IMU-envelope
baseline remain immutable. No independent-held-out or native-phone claim.

Source finding: pinned original frame_to_frame calls detectKeypoints(grid,1).
Original config grid40 (not50) uses source pixel units. At160x120 this permits
at most floor(160/40)*floor(120/40)=12 newly detected points per pass before
existing-cell skips/FAST/border rejection, versus144 cells at512x512. Existing
tracks may migrate and share cells, so12 is not a bound on total tracked IDs.
The original lowres current7–19/shared0–16 result therefore conflates image
information with mechanical replenishment density. It cannot establish a camera
or texture capability limit.

One fixed configuration variant only: change detection_grid_size40→11, derived
before variant results as round(40*sqrt((160/512)*(120/512)))=11. The original API
supports one scalar cell size; this preserves transformed cell AREA approximately,
not both axis spacings under anisotropic resize. At grid11, nominal cell count is
floor(160/11)*floor(120/11)=140. Keep border19, pattern51, levels3, FAST logic,
all other source/frontend/backend parameters and original calibration unchanged.
No tunable search, alternate grid values or later threshold selection.

Reuse exact executed original binary725d8f173399d252c192d0a8f11b8e02bc2f56823331dab15ea02d8c24a78255
and original room1 archive20354392eab5cc82c9770ed29cf0130c5acce0db54a257571499008fb34c398f,
verifiedCCBY4 with attribution in ../basalt-public-replay/THIRD-PARTY-NOTICES.md.
No new tool/data acquisition, compilation, owner walk or dependency changes.
Native executable remains local undistributed with observed GPL codec closure;
original harness code scopedMIT, original BasaltBSD3/other terms not relicensed.

Three cases, all MODE=lowres with original source200HzIMU:
1. nominal entire source141s, same causal>=125ms retention/resampling as original;
2. empty pixels first121 selected lowres images;
3. frozen first transformed pixels first121 selected lowres images.
Controls are prefixes of lowres selection, not original20Hz121-image prefixes.
Keep source clocks/int64ns, source identities and actual intervals/drop counts.
No future images, no nominal retimestamp or receipt/acquisition mapping.

Original30-ID current/shared, bbox.05, camera-gap250ms, consumed-lookahead10ms,
maximum observed IMU-gap20ms, source/finite/order/revision and permanent loss-latch
contracts remain identical. All native-qualified positions stay0. Finite states,
more detections or eventual high counts after loss do not establish continuity.
Empty/frozen source invalidation remains mandatory. Do not weaken latches/gates
or tune after this result. No final smoother, GT candidate args, oracle restart.

Total actual candidate budget120s across these3cases, one execution each, including
failed/timeouts, serial - no compiler. CPU lane must be coordinated before run.
Fresh runID/pending result prevents old success exposure. Retain failure/status/
partial/malformed outputs and remaining selected query denominators if capped.
All three candidates exit before scorer opens truth. Same frozen independent
first-emitted-origin scorer, nearestPAST<=20ms, no future/interpolation/global/
scale/endpoint/restart fit. Report all support/unsupported/missing/contract counts,
first-origin unknown, descriptive relative spans and prefix limits, actual delay,
errors only where diagnostically supported, source/hash/build identity. No raw
imagery/IMU/GT/pose rows/coordinates/runtime matrices in Git/messages. All raw
outputs/logs external; only derived aggregates and authored tests persisted.

A separate method must address continuity/relocalization/calibration/native source
mapping or sparseIMU if those fail; this one grid-density experiment does not
solve them and will preserve all original failures.
