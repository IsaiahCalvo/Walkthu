<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Verification

- Indoor PR #106 runs checks in this cloud workspace. Keep `[skip ci]` in every pushed PR HEAD commit message until a zero-cost hosted execution route is independently established. This repository is private; observed hosted jobs were rejected before runner assignment. Do not dispatch hosted builds, change billing, or infer free capacity. Keep the required local verification commands below.

- For the iPhone tracking experiment, read `experiments/iphone-motion-check/STATIC-PHONE.md` before publishing. Prefer the already authenticated Vercel Hobby connection to self-host the exported experiment without Expo login or cloud restart. `CLOUD-AUTH.md` is an optional EAS alternative. The owner requires cloud execution, no paid services, a permanent QR and compatible updates on reopen. Never ask for credentials in chat or default to a Mac/manual source installation. Preserve the separate lab project and Survey's production update branch.

- Run `npm run verify` before handing back code changes when dependencies are installed.
- `npm run verify` runs shared/web tests, typechecks shared/web/mobile, then builds shared/web.
- Run `npm run verify:lint` when touching lint-sensitive code or before handoff on broad refactors.
- Web tests are first-class: use `npm run test:web` for web-only changes and `npm run test:shared` for shared package changes.

## Parallel Work Rules

- Read `docs/parallel-work-readiness.md` before splitting work across multiple agents.
- Claim explicit ownership before editing any hotspot file listed there.
- Keep parallel agents on disjoint write sets. If two issues touch the same hotspot, serialize those issues or split the hotspot first.
- Prefer compatibility-preserving extraction: move code behind a new module while keeping the old import/export surface working.
- Import server actions from their domain modules under `apps/web/src/app/actions/`. Keep `@/app/actions` as a compatibility surface, not a place for new imports or logic.
- Do not combine schema/RLS changes with unrelated UI refactors.
- For Linear issues assigned to agents, use `docs/linear-agent-ready-issue-template.md`.

## High-Conflict Files

The canonical hotspot list lives in `docs/parallel-work-readiness.md#hotspot-files`.
Do not maintain a second file list here. Before editing a listed hotspot, claim
ownership in the active thread or Linear issue.

## Comment Policy

- Keep comments that explain non-obvious browser, framework, data, or ordering constraints.
- Remove stale phase-plan archaeology when touching nearby code, or rewrite it as current intent.
- Do not add comments that merely restate what the code already says.
