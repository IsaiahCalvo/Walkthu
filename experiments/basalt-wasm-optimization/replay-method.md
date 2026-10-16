# First exact scalar-O3 paired replay

The frozen replay-plan selects only Mono's sealed original-config7 baseline8-nominal201 tape (source publication0ebe4f0), exactSHAafdf6219a44239caf3cab7717f7ac0e7658d8b679a0cd5804a31269d1bdabc0a:1231617B/2403 attempted calls =create1+IMU1999+camera201+pump201+finish1. CalibrationSHA974a5e0d2ea9d47e7481b11a1026bea8de62bea36721d402744bf78eb02a3b59 and original configSHA3b4d22e2 stay byte exact. Config field7 still gives8 attempts; no15 factor, coordinate model, feature frontend, source validity, solver, metadata or gate change. All19 imports and7 exports of candidate4c39b58f match original9224; modules were validated but never instantiated in the artifact/tape inspection.

Use actual host8a409 and independent original/O3 modules. The comparator self-source SHA is frozen in replay-plan. It revalidates all immutable artifacts/receipt/tape/files, alternating call order by ordinal and comparing complete responses under the already declared exactness/tolerances. At least one actual emitted response and optimizer-attempted pump in BOTH modules is mandatory; unknown/error-only equality fails. Existing19 comparator tests remain passed; one new selected positive-exercise admission test passed, without rerunning those19.

One later root-released CPU3 process, no execution yet:

```
taskset -c 3 timeout --kill-after=5s 620s /workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node /workspace/scratch/indoor-basalt-wasm-optimization/experiments/basalt-wasm-optimization/compare.mjs /workspace/scratch/indoor-basalt-wasm-optimization/experiments/basalt-wasm-optimization/replay-plan.json /workspace/scratch/basalt-wasm-optimization-external/paired-baseline8-201.json
```

The output must not exist: a fresh pending file precedes work, so external termination leaves pending rather than an old success.600s in-process measured gate;620s external stop +5s kill grace is explicitly separate because synchronous WASM cannot interrupt itself. Record actual process exit/whole elapsed and any pending/failed output under the root lease; do not relabel killed runs. No frontend/bridge/UI/mobile timing qualification, physical accuracy, native acquisition/up calibration, model-health improvement, promotion or default/config change follows from paired backend parity or observed host cost. No GT, fit or endpoint information is read.
