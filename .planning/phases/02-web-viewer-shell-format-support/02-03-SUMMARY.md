---
phase: 02
plan: 03
title: Tab shell — Drawboard-style tabs, restore prompt, avatar menu, layout integration
subsystem: web-tab-shell
tags: [tab-shell, localStorage, custom-events, layout, auth, dark-theme]
dependency_graph:
  requires:
    - "Plan 02-01 (globals.css dark tokens, auth carry-forward)"
    - "Plan 02-02 (HomeTabContent dispatches walkthrough.open + checks __walkthroughTabShellMounted)"
  provides:
    - "useTabState hook (localStorage-backed tab state machine, key walkthrough.openTabIds.v1)"
    - "<TabShell> client orchestrator that listens for walkthrough.open / .renamed / .close"
    - "<TabShellWrapper> RSC seam — passes user prop into client TabShell"
    - "window.__walkthroughTabShellMounted flag (so HomeTabContent can detect tab-shell ownership)"
    - "Drawboard-parity tab strip with Home pinned leftmost (⌂) + walkthrough hover-X close"
    - "Blocking restore-prompt modal with verbatim UI-SPEC copy"
    - "AvatarMenu replacing the legacy <AppHeader> sign-out form"
  affects:
    - "apps/web/src/app/layout.tsx (now async RSC)"
    - "Legacy <AppHeader> is no longer mounted in the layout tree (deferred deletion: Plan 04 or later)"
tech_stack:
  added: []
  patterns:
    - "next/navigation useRouter().push() for soft URL updates"
    - "Server Action via <form action={signOutAction}> (carry-forward from app-header.tsx)"
    - "Versioned localStorage key (v1) for forward-compatible schema bumps"
    - "Phase 1 anti-pattern fix: default: throw RangeError(...) on every tab.kind switch"
    - "RSC → 'use client' seam: TabShellWrapper (server) → TabShell (client) → children (server)"
key_files:
  created:
    - apps/web/src/components/tab-shell/tab-state.ts
    - apps/web/src/components/tab-shell/restore-prompt.tsx
    - apps/web/src/components/tab-shell/avatar-menu.tsx
    - apps/web/src/components/tab-shell/tab-pill.tsx
    - apps/web/src/components/tab-shell/tab-strip.tsx
    - apps/web/src/components/tab-shell/tab-shell.tsx
    - apps/web/src/components/tab-shell/tab-shell-wrapper.tsx
  modified:
    - apps/web/src/app/layout.tsx
decisions:
  - "Tab name (cached label) stored in TabId variant — denormalized cache, refreshed via walkthrough.renamed event"
  - "openWalkthrough() now updates the cached name when focusing an existing tab (rename flow integration)"
  - "Restore-prompt threshold: ≥1 walkthrough tab (not >1) — single restored tab still benefits from prompt"
  - "No MAX_TABS cap (accept threat T-02-03-04 per plan)"
  - "Active-index recompute on close: shift-left if closed-before-active; fallback-to-previous if closed-active"
metrics:
  duration_minutes: ~25
  completed_date: 2026-04-27
  tasks_completed: 3
  files_changed: 8
  commits: 3
---

# Phase 2 Plan 03: Tab shell Summary

Drawboard-style client-side tab shell wrapping every authed page in the web app: a localStorage-backed state machine (`useTabState`), a tab strip with Home pinned leftmost + walkthrough hover-X close, a blocking restore prompt on reload, an avatar dropdown that replaces the legacy `<AppHeader>` sign-out form, and an async RSC `RootLayout` that conditionally mounts the shell for authed users.

## What this plan delivers

| Surface | Contract |
| --- | --- |
| `useTabState(initialTabs)` | Returns `{ tabs, activeIndex, openWalkthrough, closeTab, setActive, showRestorePrompt, restoreTabCount, acceptRestore, declineRestore }`. localStorage persistence is gated on the user resolving the restore prompt — the home-only placeholder shown during the prompt is **not** persisted. |
| `<TabShell user children>` | Reads `loadTabsFromStorage()` once on first client render, synthesizes a deep-link tab from `/walkthroughs/<id>`, listens for three CustomEvents, dispatches `router.push()` for URL syncs, sets `window.__walkthroughTabShellMounted` on mount + clears on unmount. |
| `<TabShellWrapper user children>` | Server Component boundary. Required because `<TabShell>` is `'use client'` and `getCurrentUser()` must stay server-side. |
| `<TabPill tab isActive onActivate onClose?>` | Pure presentational; Home variant (88px wide, ⌂ glyph, no close) and Walkthrough variant (200px wide, hover-X close button); literal-union switch with `default: throw RangeError(...)`. |
| `<TabStrip state actions user onActivateHome onActivateWalkthrough>` | Composes `<TabPill>` array left-flush + `<AvatarMenu>` right; horizontally scrollable. |
| `<RestorePrompt tabCount onAccept onDecline>` | Blocking modal with `role="dialog"` + `aria-modal="true"`. Verbatim UI-SPEC copy. |
| `<AvatarMenu user>` | Avatar circle (first letter of email) → click reveals dropdown with email + Sign-out form action. Click-outside-to-close. |

## localStorage shape

**Key:** `walkthrough.openTabIds.v1`

**Value:** JSON-serialized `TabId[]`. Each `TabId` is a discriminated union; the v1 shape is:

```json
[
  { "kind": "home" },
  { "kind": "walkthrough", "walkthroughId": "abc-123", "name": "Acme HQ — Floor 3" },
  { "kind": "walkthrough", "walkthroughId": "def-456", "name": "Walkthrough" }
]
```

The first `{ "kind": "home" }` entry is canonical-leftmost: `loadTabsFromStorage` re-prepends it if missing. `walkthroughId` is required + non-empty for `walkthrough` entries; `name` is a cached label (refreshed on rename via `walkthrough.renamed` event) and falls back to the literal `"Walkthrough"` if absent.

**Forward-compat:** unknown `kind` values are silently dropped (load is recovery-mode). On a real schema bump, ship a new key like `walkthrough.openTabIds.v2` and let the v1 key age out.

**Pitfall 9 fall-back:** any `JSON.parse` exception or non-array root → return `[{ kind: "home" }]`.

## Custom event contracts (window-scope)

The tab shell decouples from page-level components via three CustomEvents:

| Event | Direction | Payload | Behavior |
| --- | --- | --- | --- |
| `walkthrough.open` | page → tab-shell | `{ walkthroughId: string; name: string }` | Calls `tab.openWalkthrough(id, name)` (focus-existing-on-duplicate per D-02) and `router.push(/walkthroughs/${id})`. |
| `walkthrough.renamed` | page → tab-shell | `{ walkthroughId: string; name: string }` | Calls `tab.openWalkthrough(id, name)` — focuses the existing tab and updates its cached label. No-op if the tab isn't open (next manual open will pick up the fresh name from page-level data). |
| `walkthrough.close` | page → tab-shell | `{ walkthroughId: string }` | Calls `tab.closeTab(idx)` for the matching tab. No-op if not found. |

`HomeTabContent` (Plan 02-02) dispatches `walkthrough.open` on card click and post-upload success; it falls back to `window.location.href = '/walkthroughs/<id>'` only when `window.__walkthroughTabShellMounted !== true`. With this plan landed, the fallback is now dead code in normal authed sessions — the flag is set on mount of `<TabShell>` and cleared on unmount.

## Window globals

| Global | Type | Lifecycle |
| --- | --- | --- |
| `window.__walkthroughTabShellMounted` | `boolean \| undefined` | Set to `true` in a `useEffect` on `<TabShell>` mount; set to `false` in the cleanup return. Used by `HomeTabContent` (Plan 02-02) to decide whether to fall back to a hard navigation. |

## Accessibility (`aria-label` strings)

| Surface | aria-label |
| --- | --- |
| Home tab pill button | `Home tab` |
| Walkthrough tab close `×` button | `Close tab` |
| AvatarMenu trigger button | `User menu` |
| RestorePrompt root | `role="dialog"` + `aria-modal="true"` + `aria-labelledby="restore-prompt-heading"` |
| Walkthrough tab `data-active` attribute | reflects `isActive` boolean for E2E grep |
| Walkthrough tab `data-walkthrough-id` attribute | mirrors the tab's `walkthroughId` |
| Tab strip root | `data-testid="tab-strip"` |
| TabShell root | `data-testid="tab-shell"` |
| Restore prompt root | `data-testid="restore-prompt"` |
| Avatar menu root / panel | `data-testid="avatar-menu"` / `data-testid="avatar-menu-panel"` |

## Phase 1 anti-pattern compliance

Every literal-union `tab.kind` switch closes with a runtime `default: throw new RangeError(...)` arm:

| File | Line | Switch context |
| --- | --- | --- |
| `apps/web/src/components/tab-shell/tab-state.ts` | 158 | `closeTab` switch (mutation invariant; throws on unknown kind) |
| `apps/web/src/components/tab-shell/tab-strip.tsx` | 41 | per-pill `onActivate` switch |
| `apps/web/src/components/tab-shell/tab-pill.tsx` | 72 | render switch (Home vs Walkthrough) |

The fourth `tab.kind` switch — `loadTabsFromStorage`'s decoder — uses `default: continue` (recovery-mode: silently drops unknown variants from corrupted/forward-version storage). This is intentional and called out in the threat register (T-02-03-01) as the "load is recovery, mutation is invariant" semantic split.

## Drift from RESEARCH.md §Pattern 1

The reference implementation in `02-RESEARCH.md` lines 285-351 was followed almost verbatim. Notable refinements made during execution:

1. **`name` field on the walkthrough TabId variant.** Research's Pattern 1 had `{ kind: 'walkthrough'; walkthroughId: string }` with no name; we extended it per the plan's `<interfaces>` block to include a denormalized cached label. Refresh path: `walkthrough.renamed` event → `openWalkthrough` (focuses-existing + updates cache).
2. **Restore-prompt threshold.** Research suggested showing the prompt when storage has `tabs.length > 1` (more than just Home). Our hook uses `walkthroughCount >= 1` — a single saved walkthrough still benefits from the prompt (closer to Drawboard parity; the user still chose to "save" that tab).
3. **`useTabState` hook signature.** Research's draft called `loadTabsFromStorage` *inside* the hook on first render via a lazy `useState(() => …)`. We instead pass `initialTabs` as a prop, with the `<TabShell>` parent doing the read. Reason: keeps the hook pure for unit-testing (no hidden side effect at construction); matches what the plan's `<interfaces>` section locked.
4. **`closeTab` active-index recompute.** Research's draft used `Math.min(prev.activeIndex, tabs.length - 1)`, which doesn't shift left when you close a tab to the *left* of the active tab. We extended it: shift-left if `index < activeIndex`; fall-back-to-previous if `index === activeIndex`; clamp to `[0, tabs.length - 1]`. This matches the must-haves truth: "the active index falls back to the previous tab" on close.
5. **No `MAX_TABS` cap.** Threat register T-02-03-04 accepts unbounded tab counts (localStorage's ~5MB quota is the hard ceiling). If real users hit the cap, add `MAX_TABS = 50` guard in `openWalkthrough`.

No drift from `02-UI-SPEC.md` copy / measurements / colors.

## Plan 02-02 hand-off contract verified

`HomeTabContent` (Plan 02-02 — already shipped) at `apps/web/src/components/upload/home-tab-content.tsx`:
- Dispatches `new CustomEvent("walkthrough.open", { detail: { walkthroughId, name } })` on card click and post-upload success.
- Reads `window.__walkthroughTabShellMounted` and falls back to `window.location.href` only if the flag is missing.

Plan 02-03 (this plan) wires the receiving end:
- `<TabShell>` `useEffect` sets `window.__walkthroughTabShellMounted = true` on mount and clears it on unmount.
- `<TabShell>` `useEffect` adds a `walkthrough.open` listener that calls `openWalkthrough()` (focus-existing-on-duplicate per D-02) and `router.push(/walkthroughs/${id})`.

Both halves of the contract are now wired. `HomeTabContent`'s `window.location.href` fallback is dead code in normal authed sessions.

## Compliance with mandates

| Mandate | Status | Evidence |
| --- | --- | --- |
| `walkthrough.open` listener wired | OK | `tab-shell.tsx` lines 73-78 add the listener; cleanup removes it on unmount. |
| `window.__walkthroughTabShellMounted` flag set on mount | OK | `tab-shell.tsx` lines 64-71 `useEffect`. |
| Every `tab.kind` switch has `default: throw RangeError(...)` | OK | 3 mutation sites confirmed; load decoder uses `default: continue` per intentional recovery semantics (documented). |
| `apps/web/src/app/layout.tsx` is async RSC + dark theme | OK | `export default async function RootLayout` + `bg-[var(--bg-canvas)] text-[var(--text-primary)]` body class. |
| `<TabShell>` is `'use client'`; `<TabShellWrapper>` is RSC | OK | wrapper has no `"use client"` directive; shell starts with `"use client"`. |
| Geist + Geist_Mono font setup preserved | OK | unchanged from existing layout.tsx. |
| `suppressHydrationWarning` retained on `<html>` and `<body>` | OK | both retained. |
| `metadata.title === "Walkthrough"` | OK | set in `metadata` export. |
| Sign-out via `<form action={signOutAction}>` | OK | `avatar-menu.tsx` lines 47-54 lift the existing pattern. |
| `npm --workspace=@walkthrough/web run typecheck` exits 0 | OK | re-run after final edit; clean. |
| `npm --workspace=@walkthrough/web run lint` exits 0 | OK | re-run after dropping unused `_index` parameter; clean (0 errors, 0 warnings). |

## Deviations from plan

### Auto-fixed issues

**1. [Rule 1 – Lint] Removed unused `_index` parameter from `activateWalkthrough`**
- **Found during:** Task 3 verify.
- **Issue:** `npm run lint` reported `'_index' is defined but never used` in `tab-shell.tsx:106:55`. Although ESLint exited 0 (warning, not error), the parameter was a leftover from the plan's literal-code snippet.
- **Fix:** Dropped the second arg from `activateWalkthrough(walkthroughId)`. The TS prop type for `<TabStrip onActivateWalkthrough>` still allows `(string, number) => void` callers because TS structurally permits dropping trailing parameters in callback contracts.
- **Files modified:** `apps/web/src/components/tab-shell/tab-shell.tsx`.
- **Commit:** rolled into `ac2b2a6` (Task 3 commit).

No other deviations from the literal plan text.

## Commits

| Hash | Task | Files | Note |
| --- | --- | --- | --- |
| `95f808c` | Task 1 | `tab-state.ts`, `restore-prompt.tsx`, `avatar-menu.tsx` | localStorage hook + modal + avatar dropdown |
| `d7338c3` | Task 2 | `tab-pill.tsx`, `tab-strip.tsx`, `tab-shell.tsx`, `tab-shell-wrapper.tsx` | UI composition + RSC seam |
| `ac2b2a6` | Task 3 | `apps/web/src/app/layout.tsx`, `tab-shell.tsx` (lint cleanup) | async RootLayout + TabShellWrapper integration |

## Manual smoke test (deferred to Plan 05)

Per the plan's verification §7:
1. Sign in → tab strip shows Home tab + avatar.
2. Click a walkthrough card on Home → new tab opens; URL updates to `/walkthroughs/<id>`.
3. Refresh → restore prompt appears with verbatim copy.
4. Click "Just Home" → state collapses to Home-only.
5. Open a walkthrough → close X → active falls back to previous tab.
6. Click avatar → menu shows email + Sign out form.

## Self-Check: PASSED

**Files exist:**
- `apps/web/src/components/tab-shell/tab-state.ts` FOUND
- `apps/web/src/components/tab-shell/restore-prompt.tsx` FOUND
- `apps/web/src/components/tab-shell/avatar-menu.tsx` FOUND
- `apps/web/src/components/tab-shell/tab-pill.tsx` FOUND
- `apps/web/src/components/tab-shell/tab-strip.tsx` FOUND
- `apps/web/src/components/tab-shell/tab-shell.tsx` FOUND
- `apps/web/src/components/tab-shell/tab-shell-wrapper.tsx` FOUND
- `apps/web/src/app/layout.tsx` FOUND

**Commits exist:**
- `95f808c` FOUND
- `d7338c3` FOUND
- `ac2b2a6` FOUND
