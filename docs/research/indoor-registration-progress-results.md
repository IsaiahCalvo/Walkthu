# Current-source registration guidance

The actual viewer now asks for the first camera-alignment confirmation when a
saved manual fix preceded camera startup. It asks for a separated second fix
only after the engine has a current compatible source-backed tie. Repeating
the same point or moving insufficiently does not announce alignment. Loss/frame
replacement requires a new first tie; browsing/link mode does not create one.

`IndoorTrackingSnapshot.registrationProgress` is additive:
`source-unavailable`, `needs-first-fix`, `needs-separated-fix`, or `registered`.
It uses the existing time/qualification-eligible source, known handedness and
available vertical/floor-continuity information. A single tie must match that
exact provider/frame/clock key, current explicit fix event, page/dimensions,
current asset revision and physical floor. Manual-fix count, browsed page,
annotation and equipment state supply none of this evidence. Two providers'
separate single ties cannot become a registration. `registered` appears only
after the existing projection, floor and provider-disagreement path succeeds.

The engine's event admission, timing/uncertainty/floor gates, tie creation,
two-fix separation, translation correction, projection and loss behavior remain
unchanged. A stale source yields `source-unavailable`; it does not manufacture
a new tie or change the existing lifecycle policy. There is no new physical
accuracy, walking-heading or clock/frame qualification.

The panel keeps one instruction line: “Confirm where you are to align camera
motion.” then “Move, then confirm a second position on the same page.” A source
that cannot support registration is not instructed to provide a fictitious
second anchor. Existing floor-loss and pause messages retain precedence.

## Scope and source inputs

Isolated branch from `504746fd061a0f27fadb37f53abc7e4668280f0c`.
Provider cancellation commits `b2f5d9f10253b144208bd81622eb9eccc7b9c623`
and `d95acc6e6cedd73d724d1686ff52638dd2f995af` were cherry-picked only as
dependencies (local copies `28fb675`, `cf13e0d`); root already owns them.
This change owns shared indoor types/engine/tests and the actual panel/tests.
It changes no provider, viewer shell, page-link storage, calibration, native
source, stable lab/QR, inbox, schema or deployment. AGENTS.md, parallel ownership
rules and installed Next.js Server and Client Components guide were read.
Existing dependencies were reused with local links, including this worktree's
own shared package, without installs.

| Source | SHA256 |
| --- | --- |
| `packages/shared/src/indoor/types.ts` | `9f98e8c5a86cd0162bfa8b57f88aacd088797794af65d9dc6a2a930d29137e2e` |
| `packages/shared/src/indoor/engine.ts` | `a6e84a26f23006aea3cafefbf4b3f478f89123366f73812b0d76eea4eec1c996` |
| `packages/shared/src/indoor/engine.test.ts` | `1499f9a2d0a9162c2190af17befaecb25cf0613f25bbcbdc521d1b43439780dd` |
| `indoor-tracking-panel.tsx` | `6d7c590588224ba2fdb0e8e111cb0584c7bf18b0f9279ade724d74b1048c2876` |
| `indoor-tracking-panel.test.tsx` | `11bd254e23db09775cc25219ecb9ff22d4444c403ca7f99b125e25f7b66b7172` |

## Actual focused checks and retained failure

Checks ran after the parent's exclusive CPU release, within a cumulative
120-second allowance. Total including failed/earlier checks: **116.169695s**.

- Shared engine: **41/41 pass**, using Vitest `run src/indoor/engine.test.ts
  --maxWorkers=1` from `packages/shared`.
- Actual panel: **11/11 pass**, using Vitest `run
  src/components/viewer/indoor-tracking/indoor-tracking-panel.test.tsx
  --maxWorkers=1` from `apps/web`. This includes the real
  `createWebXRProvider` through `importOriginal`, with structural authored
  browser globals: pending native request → Pause → Resume → a second request
  before the first resolves. Late old/new sessions each end once. No real
  permission, camera, WebGL session or sensor hardware ran.
- Shared TypeScript: `tsc -p packages/shared/tsconfig.json --noEmit`, exit0.
- Scoped panel/test ESLint: exit0 after the final test change.
- Extra full-web `tsc --noEmit --incremental false` reached the remaining
  **73.628765s** allowance, exit124, with an empty log. This is **not** a web
  typecheck pass. Root owns the fresh full application gate after integration.

Commands use `node /workspace/scratch/indoor-runtime/node_modules/vitest/vitest.mjs`,
`typescript/bin/tsc`, or `eslint/bin/eslint.js`; exact argv/cwd/exit/wall records
remain in `/tmp/walkthu-registration-progress-checks/{initial-receipt,progress-only-receipt,receipt}.json`.
The aggregate `evidence.json` SHA256 is
`e5b05826131517d187e8d196d821e17a181dcdd2cd8b80531fc8d5f6d491da32`. The original aggregate (`2d37a6872ae0ebb8f9a1de710ff2002f3335b171591993847c2a99263523cc38`)
remains preserved externally as `evidence-before-owner-label-correction.json`.
Its misleading `independent_engine_result` key was renamed `shared_engine_result`;
all tests above were executed by the implementation agent. The independent
reviewer inspected source and saved logs without executing tests.

The first focused engine invocation retained 40 passes/one authored failure in
2.131040s. The test expected `needs-first-fix` immediately after Resume, but
received `source-unavailable`. Existing Resume deliberately clears poses. The
fixture was corrected to require a fresh post-resume source; no engine gate was
weakened. Exact failed log SHA256:
`50f5193555926913af59f338cdc37cd8518f2e19ff9e6c1595a7a4906be78e23`.

```text
FAIL does not report a stale, paused or invalid-query source as registered
Expected: "needs-first-fix"
Received: "source-unavailable"
```

The final panel log SHA256 is
`22be712f13147fc680e61a2307afacfad5e9ef16dac4912ee14f2c3f27165147`;
the final lint and timed-out web-types logs are both empty
(`e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`).
A final process-state scan found zero matching live Node workers in this
worktree. No browser/estimator/dataset/private-trace replay or production build
was run. Existing authored browser evidence is not relabelled as a new run.

## Correction to the preceding completion audit

The comparison in `indoor-mvp-completion-audit.md` of app tree `7a7c919...` with
`5a931c0...` compared different tree scopes. At the same `504746f` checkpoint,
`git rev-parse 504746f:apps` is
`7a7c919f7aa23fc0366811921c71f3d24c6baa9a`, while `:apps/web` is
`5a931c063ba9c8dbb400b10afcee31b05d464339`. The latter was **not evidence of
changed application code**. This additive correction preserves the original
audit/checkpoint without inventing a newer browser run or full-gate result.

Independent source review passed **29 checks**, with no findings or source edits.
The separate read-only proof is
`/tmp/walkthu-registration-progress-independent-audit.json`, SHA256
`a9bcaed526b43832cc96194a55d7e3148dbf0883d79c9fb961febfc644f6aa9a`.
It verifies the five final source identities, unchanged preexisting engine
admission/math/gates, source-backed tie semantics, the actual-provider panel
control, and saved check/failure receipts. It does not claim independent test
execution, report-publication review or a full application gate.

Next: root's fresh integrated gate. Explicit
reusable physical-level bindings remain a separate backlog task; this slice
does not require preclassifying supplied plans or silently relocate the person.
