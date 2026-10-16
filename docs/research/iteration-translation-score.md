# Post-seal iteration-factor translation qualification

The four fixed nominal201 cases are now independently scored against the pinned
TUM VI room1 MoCap reference. This is evidence of short conditional **translation**
tracking on a public rig; it is not phone/carry/heading/floor/live qualification.
Every method loses eligibility before the ten-second input ends. No product
configuration, convergence gate, registration or automatic revisit changed.

The frozen protocol b024065d1f66a3bd011b665ddce44e13027c6c12ad4db4234d01719257ec4e2d
was committed before any candidate/GT row access. Actual one attempt completed
with exit0:10 new adapter controls pass, all4 cases/804 source queries parsed,
465 conditional candidates scored,16541 GT rows. Inputs/source hashes are identical
before/after; no subprocess created and bounded PPid cleanup scan finds0 children.
Scoring receipt elapsed3.416288s is measured before final cleanup/serialization;
outer timeout180s exits0. The original execution cap170s and whole180s were retained.
CPU2; other agents usedCPU0/1/3, so no quiet-host or latency inference is made.
The existing12 unchanged geometric controls were not rerun.

| Fixed method | Candidates /201 | Waiting / lost unknown | Eligible span s | Reference eligible path m | RMSE excluding forced anchor mm | Max error mm | Endpoint error mm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| baseline8 |106|34 /61|5.2502|0.64539|5.851|27.742|27.742|
| baseline16 |125|33 /43|6.2000|1.28700|7.440|29.029|5.512|
| quota60x8 |109|34 /58|5.4000|0.66944|3.903|11.034|6.119|
| quota60x16 |125|33 /43|6.2000|1.28700|4.762|12.998|2.214|

All201 camera-query references match. The **entire input** spans10.001321s and
3.272434m of reference path, endpoint displacement1.497346m. Eligible endpoint
displacements are0.558155m/0.153565m/0.570178m/0.153565m respectively. Small endpoint
error at16 attempts therefore does not summarize the entire trajectory; these
segments return toward their anchor and exclude the remaining43 source queries.
Reference path is sampled at camera query times, not full120Hz MoCap arc length.
Every unknown stays in the201 denominator; raw ineligible estimator poses are not
used to fill the missing path. Different eligible intervals mean these aggregate
RMSE values alone do not establish one method is globally more accurate.

The prior26-candidate result covered only0.01347m; the new frozen segments cover
0.645–1.287m. That extends the evidence beyond that nearly static prefix, while
remaining one public rig sequence,5.25–6.20s conditional segments and no real-device
carry, long walk, recovery, native geometry or live deadline qualification.

Association preserves exact integer source ns with immediate GT brackets<=20ms;
no extrapolation or fitted clock offset. Alignment is one fixed first-candidate
SE3, scale1, never a future trajectory fit. That first anchor uses reference
orientation unavailable from a single user map tap. No walking direction is
inferred from the rig yaw or its reference orientation.

Frame authority was checked against the **actual compiled** port/reactor.cpp
SHA1930fe7264aa6daf22fcd68ab4330b9bf903a8dfeb6138b7a729487a7c5bc12f:
its serializer directly emits `state->T_w_i.translation()` and unit quaternion.
The author states processed timestamps are consistent and GT is already in the
IMU frame; original Basalt loader reads ns/metres/WXYZ into SE3. The estimator's
provided `T_imu_cam` calibrates the visual observation model. Applying that camera
or marker lever arm again to emitted IMU poses or corrected GT would introduce a
frame error. See the source audit for exact hashes/lines and original author URL
https://cvg.cit.tum.de/data/datasets/visual-inertial-dataset. Dataset CC BY4.0:
Schubert et al., *The TUM VI Benchmark for Evaluating Visual-Inertial Odometry*,
IROS2018. No reference/sensor rows are redistributed.

Code, frozen inputs, command and aggregate evidence are in
`experiments/iteration-translation-score/`. Raw input/GT/poses remain external.
Next executable task: qualify the prospective isotropic native higher-resolution
profile under unchanged support/convergence gates, then compare the separately
built O3 artifact against exact pre-call ABI tapes before any default promotion.
This score is post-seal only and cannot tune either prospective experiment.
