This prepares the next full `npm run verify:lint` attempt; it does not run it or
claim the app passes. Failed/superseded prior attempts and their original fixture
budgets stay unchanged. No app, cache, guest, SDK, SQL or fixture was edited.

`check-application-gate.py` adds the actual generic-context/generic-native-worker
runtime trees plus scripts to the protected committed input scope. Its existing
3600s execution/30s preflight/20s cleanup/30s postcheck remain unchanged. The outer
wrapper declares3740s including its bounded admission/owned cleanup. Core success
is mandatory: separate passing stage receipts cannot substitute for the full npm
chain, and the template cannot launch (`release:false`).

The new monitor holds one immutable OOM baseline across all stages. It targets
0.5s samples through the core preflight, whole execution, core cleanup/postcheck,
outer cleanup and first durable outer publication, with a final observation after
that publication.8000rows support4000s, exceeding the3740s outer contract; it no
longer ends at1900rows/950s. Peak conservative anon+shmem+kernel must stay<=15GiB,
/tmp free>=512MiB and overlay free>=128MiB. An observed breach, counter change or
invalid/missing reading is sticky; cleanup keeps sampling without a baseline reset.
Sampling is discrete; actual maximum gaps are retained, not a claim of continuous
instantaneous memory measurement. Resource failure or late unknown cleanup cannot
become a full pass. Final receipt and mandatory post-write terminal are both
required; last small metadata publication itself is bounded by terminal wall.

Node22 binary SHA/version and npm/Python/Git/supervisor/wrapper/monitor identities
are exact plan inputs. Verified monitor bytes execute only after hashing. PATH
must resolve the pinned Node/npm, NODE_OPTIONS is exactly2GiB and Vitest workers1.
That heap is per process. The prospective3GiB physical allowance is a planning
forecast, not an OS quota; heavy replay/Gradle must stop, and fresh live admission
is required. Source commit/clean protected trees and all tool identities are
rechecked. A resource failure gracefully interrupts the core supervisor; owned
subreaper cleanup retains original residue and refuses final unknown/live/zombie
children. No unrelated process signaling or cache deletion is provided.

Fourteen initial authored controls passed1.283s/20; three affected amendment
controls passed0.269s/20 (16distinct methods, not one final16-method rerun). They
cover7501observations through simulated3750s, breach after old1900capacity,
independent disk guards, shared-memory/kernel inclusion, all OOM counters and
rollback, invalid observations, capacity exhaustion, template/stage substitution,
changed/missing tools and actual harmless detached-Python-child reaping. Source
pins matched and both test groups were absent. No npm/app/database/browser/build
or estimator was executed.

A current native-quality import is only authored in Mono's isolated generic
branch; it is not integrated/frozen in the root. Do not pin an absent tree.
`native-quality-protection.pending.patch` is deliberately unapplied: after the
actual runtime import and experiments/basalt-native-quality tree integrate, add
that protected path and regenerate the plan before releasing the full gate.
Root also waits for final assets/128-browser/selftest/app source. This is a source
preparation dependency, not permission to launch now.

After final root source settles (commands shown for the future, NOT run here):

    taskset -c 1,4 python -B docs/research/indoor-final-gate-v12/prepare_plan.py \
      --root /workspace/scratch/indoor-runtime \
      --node /workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node \
      --output /tmp/walkthu-v12-unreleased-UNIQUE.json --label mounted-full-v12

Root must explicitly authorize execution, create one fresh exact released plan,
and record its SHA. Then the corresponding reviewed command is:

    taskset -c 1,4 python -B docs/research/indoor-final-gate-v12/run.py \
      --plan /tmp/walkthu-v12-released-UNIQUE.json --plan-sha256 EXACT_RECORDED_SHA

The plan generator refuses dirty protected inputs and always emits releasefalse.
No full plan was snapshotted or released during this task. Source/helper hashes,
forecast and exact authored-control receipts/logs are adjacent. A full actual npm
result, source before/after, monitor coverage, mandatory post-write terminal and
owned cleanup remain necessary to finish application verification.
