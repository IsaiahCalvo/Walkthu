# Exact 69b inputs prepared; real default layout A failed

Canonical product input: `69b85d2423c2402f2d0e54e53f5bef0f7d39ba50`.
The read-only forecast, complete source/dependency materialization and exact build
input freeze passed. All 14,070 tracked source bodies were populated; 12,384 use
qualified same-hash source links. All 64,826 installed bodies (1,537,783,532 logical
bytes) were rehashed and linked with internal workspace aliases. Historical
manifests remain unchanged; intentional link-count/ctime changes were recorded.

The selected split-filesystem allocation model needed 782,323,712 TMP bytes
against 789,827,584 available. The legacy model still refused at 815,874,048;
its refusal remains explicit. Normal 128 MiB growth, 512 MiB floor and 32 MiB
margin were preserved. This is engineering accounting, not a filesystem bound.

The actual unchanged `npm run build` then **failed**. Next 16.2.10 default
Turbopack compiled far enough to execute generated PostCSS code from the real
external output directory, where ordinary Node lookup could not resolve
`@tailwindcss/postcss`. The package exists in the isolated root. Seven CSS errors
share this resolution failure. No mocked fonts, custom bundler/root/config,
`NODE_PATH`, package installation or output substitution was used.

Actual npm exit 1 after 60.032 seconds; whole Bash 117.004 seconds. Complete input
pre/post guards held (27.396 / 27.446 seconds), all known processes terminated,
and OOM counters stayed zero. Peak sampled combined RSS was 1,376,923,648 bytes;
failed output occupied 60,489,728 allocated bytes. The failed target, supervisor
files, source manifests and launch/terminal evidence remain retained. No product
correctness failure or production success is inferred from this layout failure.

Nine new authored controls passed for an explicitly different layout candidate:
NEW namespace/next plus a sibling namespace/node_modules bridge into the isolated
root. Natural package-entry resolution is RED without that bridge and GREEN with
it, without importing PostCSS. Actual installed Next cleanup on authored fixtures
clears child contents while preserving the sibling bridge and original bodies.
Retarget, replacement, escape, unexpected sibling and accounting guards passed.
Eight additional actual-runner policy/CLI controls passed, including exact app
root/logical-link binding and refusal of unknown internal output symlinks or
failed/unknown observations. These remain distinct from the old seven runner,
eight donor, nine arithmetic, eleven read-only and fifteen retirement controls.

The new B setup and real production retry are still separately admitted phases.
The actual v3 runner preserves unchanged commands and budgets, reuses immutable
95cd source/dependency manifests after held layout-A guards, verifies the bridge
at admission/sampling/pre/post, and refuses internal output aliases. The real
B compatibility is UNKNOWN here. Full `npm run verify:lint` remains unrun on 69b;
cloud build/layout evidence is not physical tracking accuracy or a device walk.

`phase-results.json` binds exact plans, scripts, receipts, tool outcomes and
external evidence hashes. Compact independent terminal proofs and source/input
summaries are retained here. Full body manifests, sampled raw memory statistics,
failed output and authored fixtures remain external, never relabelled or pruned.
A source-only generated-owner syntax error was caught before any owner/link
execution; its failed-source hash is retained separately from application results.
The forecast outer timeout briefly inherited broader CPU affinity before root
corrected it; subsequent materialization/freezer/build guardians started under
taskset. These are sampled ownership observations, not continuous hard quotas.
