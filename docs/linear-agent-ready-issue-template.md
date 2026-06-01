# Linear Agent-Ready Issue Template

Use this template when creating Linear issues that should be safe for an agent
to own without extra clarification. Keep each issue small enough that its write
set is obvious and disjoint from nearby work.

````markdown
## Context

Why this matters:
- <Product, performance, architecture, or parallel-work reason>

Relevant docs:
- `docs/parallel-work-readiness.md`
- <Any issue-specific doc, audit, or design note>

## Goal

Deliver <one observable outcome>. This issue is done when <specific behavior,
test, or file-state change> is true.

## Ownership

Allowed edit paths:
- `<path-or-glob>`
- `<path-or-glob>`

Primary owner for:
- <module/interface/behavior this agent owns>

## Do Not Touch

- <hotspot or neighboring lane>
- <schema/RLS files, if not part of this issue>
- <shared UI or action barrel that must stay compatibility-only>

## Dependencies

Blocked by:
- <Linear issue id or "None">

Coordinates with:
- <active owner/lane or "None">

## Implementation Notes

- Preserve existing imports/exports unless this issue explicitly changes them.
- Prefer compatibility-preserving extraction when reducing a hotspot.
- Keep tests focused on the interface this issue changes.
- Do not combine database/RLS changes with unrelated UI or refactor work.

## Acceptance Criteria

- [ ] <Observable behavior or module outcome>
- [ ] <Focused regression test or type/lint expectation>
- [ ] <No new ownership overlap with hotspot files>
- [ ] <Docs updated, if this changes agent handoff or ownership rules>

## Verification

Run:

```bash
<focused npm command>
npm run verify
```

Run `npm run verify:lint` for broad refactors, lint-sensitive code, or before
handoff when the issue touches multiple ownership lanes.

## Handoff

Return:
- Changed files
- Tests/commands run
- Remaining risks or follow-up issues
- Any hotspot ownership notes
````
