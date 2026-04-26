---
id: 02-03
title: Tab shell — Drawboard-style tabs, restore prompt, avatar menu, layout integration
phase: 02
plan: 03
type: execute
wave: 2
depends_on: [02-01]
files_modified:
  - apps/web/src/components/tab-shell/tab-state.ts
  - apps/web/src/components/tab-shell/tab-shell-wrapper.tsx
  - apps/web/src/components/tab-shell/tab-shell.tsx
  - apps/web/src/components/tab-shell/tab-strip.tsx
  - apps/web/src/components/tab-shell/tab-pill.tsx
  - apps/web/src/components/tab-shell/restore-prompt.tsx
  - apps/web/src/components/tab-shell/avatar-menu.tsx
  - apps/web/src/app/layout.tsx
autonomous: true
requirements:
  - VIEW-01
  - VIEW-02
must_haves:
  truths:
    - "On a fresh app load with no localStorage tabs, the user sees only the Home tab — Home cannot be closed and shows ⌂ icon."
    - "Clicking a walkthrough card on Home dispatches `walkthrough.open` and the tab shell adds a new tab focused on that walkthrough; clicking the same walkthrough again focuses the existing tab (D-02 — no duplicates)."
    - "Walkthrough tabs have a hover-X close button; clicking it removes the tab; the active index falls back to the previous tab."
    - "Open tab IDs persist in localStorage at key `walkthrough.openTabIds.v1`; on reload with N>1 tabs, a blocking restore-prompt modal appears: `Reopen the [N] walkthroughs you had open, or start fresh with just Home?`."
    - "The avatar menu (top-right of tab strip) shows the user email + a Sign-out form action — replacing the legacy `<AppHeader>`."
    - "On a deep-link visit to /walkthroughs/<id>, the tab shell synthesizes a tab for that ID on mount."
    - "All `tab.kind === 'home' | 'walkthrough'` switches include a runtime `default: throw new RangeError(...)` arm (Phase 1 anti-pattern)."
    - "`window.__walkthroughTabShellMounted = true` is set when the tab shell hydrates so Plan 02's HomeTabContent can detect tab-shell ownership."
  artifacts:
    - path: "apps/web/src/components/tab-shell/tab-state.ts"
      provides: "useTabState hook — open/close/setActive + localStorage sync at key walkthrough.openTabIds.v1"
      exports: ["useTabState", "TabId", "TabState", "STORAGE_KEY", "loadTabsFromStorage"]
    - path: "apps/web/src/components/tab-shell/tab-shell-wrapper.tsx"
      provides: "Server Component boundary — passes user prop to <TabShell>"
      exports: ["TabShellWrapper"]
    - path: "apps/web/src/components/tab-shell/tab-shell.tsx"
      provides: "Client tab shell — renders TabStrip + active tab content via children prop"
      exports: ["TabShell"]
    - path: "apps/web/src/components/tab-shell/tab-strip.tsx"
      provides: "Renders TabPill array + restore prompt + avatar menu"
      exports: ["TabStrip"]
    - path: "apps/web/src/components/tab-shell/tab-pill.tsx"
      provides: "Pill component with idle/hover/active states + close X (walkthrough only)"
      exports: ["TabPill"]
    - path: "apps/web/src/components/tab-shell/restore-prompt.tsx"
      provides: "Blocking modal asking user to reopen tabs — Drawboard parity"
      exports: ["RestorePrompt"]
    - path: "apps/web/src/components/tab-shell/avatar-menu.tsx"
      provides: "Avatar dropdown with email + Sign out form action"
      exports: ["AvatarMenu"]
    - path: "apps/web/src/app/layout.tsx"
      provides: "Async RSC layout — wraps authed children in <TabShellWrapper>; dark theme body"
      contains: "TabShellWrapper"
  key_links:
    - from: "apps/web/src/components/tab-shell/tab-shell.tsx"
      to: "apps/web/src/components/tab-shell/tab-state.ts"
      via: "useTabState() hook call"
      pattern: "useTabState"
    - from: "apps/web/src/components/tab-shell/tab-shell.tsx"
      to: "Plan 02's HomeTabContent (via window.dispatchEvent('walkthrough.open'))"
      via: "window.addEventListener('walkthrough.open', ...)"
      pattern: "walkthrough.open"
    - from: "apps/web/src/app/layout.tsx"
      to: "apps/web/src/components/tab-shell/tab-shell-wrapper.tsx"
      via: "import { TabShellWrapper } + conditional render when user is authed"
      pattern: "TabShellWrapper"
    - from: "apps/web/src/components/tab-shell/avatar-menu.tsx"
      to: "apps/web/src/app/auth/actions.ts (signOutAction)"
      via: "<form action={signOutAction}>"
      pattern: "signOutAction"
user_setup: []
---

<objective>
Build the Drawboard-style tab shell that wraps every authed page in the app. Three things this plan delivers:

1. **Tab state machine** (`tab-state.ts`): a `useTabState` React hook that maintains an array of `TabId` (Home + N walkthroughs) with active-index tracking, localStorage persistence at the versioned key `walkthrough.openTabIds.v1`, focus-existing-on-duplicate (D-02), and Home-cannot-close (D-01).
2. **Tab strip UI** (`tab-shell.tsx`, `tab-strip.tsx`, `tab-pill.tsx`, `avatar-menu.tsx`): the visual tab strip per UI-SPEC + Drawboard parity — Home tab pinned leftmost with ⌂ icon and no close button, walkthrough tabs with hover-X, active-tab accent indicator, avatar menu on far right replacing the legacy `<AppHeader>`.
3. **Restore prompt** (`restore-prompt.tsx`): blocking modal on reload when localStorage has N>1 tabs, with the verbatim copy `Reopen the [N] walkthroughs you had open, or start fresh with just Home?` (D-03).

Plus the **layout integration** (`layout.tsx`): make the root layout an async RSC that fetches `getCurrentUser()` and conditionally wraps `children` in `<TabShellWrapper>` for authed users.

Purpose: This plan is a sibling of Plan 02. They share NO files (tab-shell/* + layout.tsx vs upload/* + actions.ts + page.tsx) — they can run in parallel during Wave 2. Plan 04 (the viewer) consumes both: the tab shell renders Plan 04's `<WalkthroughViewer>` inside the active walkthrough tab; Plan 02's `HomeTabContent` is rendered inside the active Home tab.

Output: 7 new tab-shell files + 1 modified layout.tsx. localStorage shape locked to `walkthrough.openTabIds.v1`. The Drawboard-style restore prompt + the Phase 1 anti-pattern `default: throw RangeError(...)` arm on every `tab.kind` switch.
</objective>

<execution_context>
@$HOME/.claude/get-shit-done/workflows/execute-plan.md
@$HOME/.claude/get-shit-done/templates/summary.md
</execution_context>

<context>
@.planning/PROJECT.md
@.planning/ROADMAP.md
@.planning/REQUIREMENTS.md
@.planning/phases/02-web-viewer-shell-format-support/02-CONTEXT.md
@.planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md
@.planning/phases/02-web-viewer-shell-format-support/02-PATTERNS.md
@.planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md
@.planning/phases/02-web-viewer-shell-format-support/02-01-SUMMARY.md
@AGENTS.md
@CLAUDE.md
@apps/web/src/app/layout.tsx
@apps/web/src/components/app-header.tsx
@apps/web/src/lib/auth.ts
@apps/web/src/app/auth/actions.ts
@docs/mockups/walkthrough-screen.html
@docs/mockups/home-screen.html

<interfaces>
<!-- Contracts this plan creates and downstream plans (04) consume. -->

From apps/web/src/components/tab-shell/tab-state.ts (NEW):
```typescript
export const STORAGE_KEY = "walkthrough.openTabIds.v1" as const;

export type TabId =
  | { kind: "home" }
  | { kind: "walkthrough"; walkthroughId: string; name: string };

export type TabState = {
  tabs: TabId[];
  activeIndex: number;
};

export type TabActions = {
  openWalkthrough(id: string, name: string): void;
  closeTab(index: number): void;
  setActive(index: number): void;
};

export function loadTabsFromStorage(): TabId[];
export function useTabState(initialTabs: TabId[]): TabState & TabActions & {
  showRestorePrompt: boolean;
  acceptRestore(): void;
  declineRestore(): void;
};
```

The `name` field on the walkthrough TabId variant is captured at openTime (from the Home card click or upload-success dispatch) — it's a denormalized cached label for the tab pill, NOT the source of truth (DB rename via Plan 04's inline-title is the source of truth). On dropping into a fresh session with just an ID restored from localStorage but no name, the tab pill renders "Walkthrough…" until the deep-link RSC fetches the real name and dispatches a `walkthrough.renamed` event the tab shell listens for.

From apps/web/src/components/tab-shell/tab-shell.tsx:
```typescript
export function TabShell({
  user,
  children,
}: {
  user: { id: string; email: string | null };
  children: React.ReactNode;
}): JSX.Element;
```

Children is the active tab content — usually the route's RSC (Home tab from `app/page.tsx`'s authed branch, or a walkthrough deep-link from `app/walkthroughs/[id]/page.tsx` per Plan 04). The shell DOES NOT swap children based on activeIndex — the URL determines what's rendered; the tab shell only manages tab pills + dispatches navigation. A walkthrough tab click navigates the URL via `history.pushState`; a Home tab click navigates to `/`.

From apps/web/src/components/tab-shell/tab-shell-wrapper.tsx (Server Component boundary):
```typescript
export function TabShellWrapper({
  user,
  children,
}: {
  user: import("@/lib/auth").CurrentUser;
  children: React.ReactNode;
}): JSX.Element;
```

This is the RSC seam — it imports `<TabShell>` (a Client Component) and passes the auth user prop. Required because `<TabShell>` is `'use client'` and we want the user fetch to stay server-side.

From apps/web/src/lib/auth.ts (existing — read-only):
```typescript
export type CurrentUser = { id: string; email: string | null };
export async function getCurrentUser(): Promise<CurrentUser | null>;
export async function requireUser(): Promise<CurrentUser>;
```

From apps/web/src/app/auth/actions.ts (existing — read-only):
```typescript
export async function signOutAction(): Promise<void>;  // form action, redirects to /
```

Custom-event contracts (window-level, used to decouple tab-shell from page-level components):

```typescript
// Dispatched by HomeTabContent walkthrough card click + by post-upload success.
// Listened by <TabShell> tab-state hook → calls openWalkthrough().
type WalkthroughOpenEvent = CustomEvent<{
  walkthroughId: string;
  name: string;
}>;
declare global {
  interface WindowEventMap {
    "walkthrough.open": WalkthroughOpenEvent;
    "walkthrough.renamed": CustomEvent<{ walkthroughId: string; name: string }>;
    "walkthrough.close": CustomEvent<{ walkthroughId: string }>;
  }
}
```
</interfaces>
</context>

<tasks>

<task type="auto">
  <name>Task 1: Write tab-state.ts (the localStorage-backed React hook) + restore-prompt.tsx + avatar-menu.tsx</name>
  <files>apps/web/src/components/tab-shell/tab-state.ts, apps/web/src/components/tab-shell/restore-prompt.tsx, apps/web/src/components/tab-shell/avatar-menu.tsx</files>
  <read_first>
    - apps/web/src/components/app-header.tsx (lines 1-25 — full file; the existing user-menu shape that avatar-menu lifts and recolors)
    - apps/web/src/app/auth/actions.ts (the `signOutAction` export)
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Pattern 1: Client-side tab shell" lines 285-351 (the full reference implementation of tab-state.ts — copy verbatim with the v1 storage key + RangeError default)
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Pitfall 9: Tab state corrupted by older localStorage shape" (lines 633-639 — try/catch JSON.parse + fall back to home-only)
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Q2. Drawboard PDF tab UX patterns" lines 980-996 (restore prompt copy)
    - .planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md §"Tab strip" copy table (Home label, walkthrough close aria-label, restore prompt heading + body + buttons — verbatim)
    - .planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md §"Restore prompt" interaction state — blocking modal centered on Home tab
    - .planning/phases/02-web-viewer-shell-format-support/02-PATTERNS.md §"apps/web/src/components/tab-shell/tab-state.ts" + §"apps/web/src/components/tab-shell/avatar-menu.tsx"
    - .planning/phases/01-foundations-spikes/.continue-here.md "Critical Anti-Patterns" → "Plan literal-code runtime hole" (every `tab.kind` switch needs `default: throw RangeError(...)`)
  </read_first>
  <action>
    **Step 1 — Write `apps/web/src/components/tab-shell/tab-state.ts`.**

    `'use client'` (uses `useState` + `useEffect`).

    Implementation:

    ```typescript
    "use client";

    import { useEffect, useState } from "react";

    export const STORAGE_KEY = "walkthrough.openTabIds.v1" as const;

    export type TabId =
      | { kind: "home" }
      | { kind: "walkthrough"; walkthroughId: string; name: string };

    export type TabState = {
      tabs: TabId[];
      activeIndex: number;
    };

    export type TabActions = {
      openWalkthrough(walkthroughId: string, name: string): void;
      closeTab(index: number): void;
      setActive(index: number): void;
    };

    const HOME_ONLY: TabId[] = [{ kind: "home" }];

    export function loadTabsFromStorage(): TabId[] {
      if (typeof window === "undefined") return HOME_ONLY;
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return HOME_ONLY;
        const parsed = JSON.parse(raw) as unknown;
        if (!Array.isArray(parsed)) return HOME_ONLY;
        const out: TabId[] = [];
        let homeSeen = false;
        for (const t of parsed) {
          if (!t || typeof t !== "object" || !("kind" in t)) continue;
          const tab = t as { kind: string; walkthroughId?: string; name?: string };
          switch (tab.kind) {
            case "home":
              if (!homeSeen) {
                out.unshift({ kind: "home" });
                homeSeen = true;
              }
              break;
            case "walkthrough":
              if (typeof tab.walkthroughId === "string" && tab.walkthroughId.length > 0) {
                out.push({
                  kind: "walkthrough",
                  walkthroughId: tab.walkthroughId,
                  name: typeof tab.name === "string" ? tab.name : "Walkthrough",
                });
              }
              break;
            default:
              // Phase 1 anti-pattern: literal-union switch needs a runtime default arm.
              // Unknown kinds (e.g. from a future version) are silently dropped here —
              // the storage key is versioned (v1) so a real schema bump uses a new key.
              continue;
          }
        }
        if (!homeSeen) out.unshift({ kind: "home" });
        return out.length ? out : HOME_ONLY;
      } catch {
        // Pitfall 9: corrupted JSON → fall back to home-only.
        return HOME_ONLY;
      }
    }

    function persist(tabs: TabId[]) {
      if (typeof window === "undefined") return;
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tabs));
      } catch {
        // private mode / quota — ignore
      }
    }

    export type UseTabStateReturn = TabState & TabActions & {
      showRestorePrompt: boolean;
      restoreTabCount: number;
      acceptRestore(): void;
      declineRestore(): void;
    };

    export function useTabState(initialTabs: TabId[]): UseTabStateReturn {
      // Determine restore-prompt visibility: only when initial load contains
      // ≥ 1 walkthrough tab (D-03). Home-only sessions skip the prompt.
      const initialWalkthroughCount = initialTabs.filter((t) => t.kind === "walkthrough").length;
      const [showRestorePrompt, setShowRestorePrompt] = useState(initialWalkthroughCount >= 1);
      const [restoreCandidate] = useState<TabId[]>(initialTabs);

      // While the prompt is showing, the active session is home-only.
      // After accept/decline, the state collapses to either initialTabs or HOME_ONLY.
      const [state, setState] = useState<TabState>({
        tabs: showRestorePrompt ? HOME_ONLY : initialTabs,
        activeIndex: 0,
      });

      // Persist on every tabs change AFTER the user has resolved the restore prompt
      useEffect(() => {
        if (showRestorePrompt) return; // don't persist the home-only placeholder
        persist(state.tabs);
      }, [state.tabs, showRestorePrompt]);

      function openWalkthrough(walkthroughId: string, name: string) {
        setState((prev) => {
          const existing = prev.tabs.findIndex(
            (t) => t.kind === "walkthrough" && t.walkthroughId === walkthroughId,
          );
          if (existing >= 0) {
            return { ...prev, activeIndex: existing };
          }
          const newTabs: TabId[] = [
            ...prev.tabs,
            { kind: "walkthrough", walkthroughId, name },
          ];
          return { tabs: newTabs, activeIndex: newTabs.length - 1 };
        });
      }

      function closeTab(index: number) {
        setState((prev) => {
          const target = prev.tabs[index];
          if (!target) return prev;
          switch (target.kind) {
            case "home":
              return prev; // Home cannot be closed (D-01)
            case "walkthrough": {
              const tabs = prev.tabs.filter((_, i) => i !== index);
              const activeIndex = Math.max(
                0,
                Math.min(prev.activeIndex - (index <= prev.activeIndex ? 1 : 0), tabs.length - 1),
              );
              return { tabs, activeIndex };
            }
            default: {
              // Phase 1 anti-pattern: literal-union switch needs a runtime default arm.
              const _exhaustive: never = target;
              throw new RangeError(`Unknown tab kind: ${JSON.stringify(_exhaustive)}`);
            }
          }
        });
      }

      function setActive(index: number) {
        setState((prev) => {
          if (index < 0 || index >= prev.tabs.length) return prev;
          return { ...prev, activeIndex: index };
        });
      }

      function acceptRestore() {
        setState({ tabs: restoreCandidate, activeIndex: 0 });
        setShowRestorePrompt(false);
      }

      function declineRestore() {
        setState({ tabs: HOME_ONLY, activeIndex: 0 });
        setShowRestorePrompt(false);
      }

      return {
        ...state,
        openWalkthrough,
        closeTab,
        setActive,
        showRestorePrompt,
        restoreTabCount: initialWalkthroughCount,
        acceptRestore,
        declineRestore,
      };
    }
    ```

    The hook accepts `initialTabs` as a parameter (rather than calling `loadTabsFromStorage` internally) so the tab-shell can do the synchronous initial-load read on the parent's first render and pass it down. This avoids the SSR/CSR mismatch Next 16 warns about with `useState(() => loadFromStorage())`.

    **Step 2 — Write `apps/web/src/components/tab-shell/restore-prompt.tsx`.**

    `'use client'`. Blocking modal — full-viewport backdrop, centered card, two buttons.

    ```tsx
    "use client";

    type Props = {
      tabCount: number;
      onAccept: () => void;
      onDecline: () => void;
    };

    export function RestorePrompt({ tabCount, onAccept, onDecline }: Props) {
      const noun = tabCount === 1 ? "walkthrough" : "walkthroughs";

      return (
        <div
          data-testid="restore-prompt"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(15,17,21,0.92)] backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="restore-prompt-heading"
        >
          <div className="w-[420px] rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-6 text-[var(--text-primary)]">
            <h2 id="restore-prompt-heading" className="text-[15px] font-semibold">
              Reopen your tabs?
            </h2>
            <p className="mt-2 text-[13px] text-[var(--text-muted)]">
              You had {tabCount} {noun} open last time.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={onDecline}
                className="rounded-md border border-[var(--border-2)] bg-transparent px-4 py-2 text-[13px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-elev-1)]"
              >
                Just Home
              </button>
              <button
                type="button"
                onClick={onAccept}
                className="rounded-md bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-white"
              >
                Reopen tabs
              </button>
            </div>
          </div>
        </div>
      );
    }
    ```

    Copy is verbatim from UI-SPEC §"Tab strip" → "Restore prompt heading / body / primary CTA / secondary CTA".

    **Step 3 — Write `apps/web/src/components/tab-shell/avatar-menu.tsx`.**

    `'use client'`. Avatar dropdown — clicking the avatar reveals a small panel with the email + Sign-out form. Lifts the existing `<form action={signOutAction}>` pattern from `app-header.tsx:14-18`.

    ```tsx
    "use client";

    import { useState, useEffect, useRef } from "react";
    import { signOutAction } from "@/app/auth/actions";

    type Props = { user: { id: string; email: string | null } };

    export function AvatarMenu({ user }: Props) {
      const [open, setOpen] = useState(false);
      const ref = useRef<HTMLDivElement>(null);

      useEffect(() => {
        function onClickOutside(e: MouseEvent) {
          if (ref.current && !ref.current.contains(e.target as Node)) {
            setOpen(false);
          }
        }
        if (open) {
          document.addEventListener("mousedown", onClickOutside);
          return () => document.removeEventListener("mousedown", onClickOutside);
        }
      }, [open]);

      const initial = (user.email ?? "?").charAt(0).toUpperCase();

      return (
        <div ref={ref} className="relative" data-testid="avatar-menu">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-label="User menu"
            aria-expanded={open}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-elev-1)] text-[13px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
          >
            {initial}
          </button>
          {open ? (
            <div
              data-testid="avatar-menu-panel"
              className="absolute right-0 top-10 w-56 rounded-md border border-[var(--border-1)] bg-[var(--bg-chrome)] p-2 shadow-lg"
              role="menu"
            >
              <div className="px-3 py-2 text-[12px] text-[var(--text-muted)] truncate">
                {user.email ?? "(no email)"}
              </div>
              <div className="my-1 border-t border-[var(--border-1)]" />
              <form action={signOutAction}>
                <button
                  type="submit"
                  className="block w-full rounded-md px-3 py-2 text-left text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-1)]"
                >
                  Sign out
                </button>
              </form>
            </div>
          ) : null}
        </div>
      );
    }
    ```
  </action>
  <verify>
    <automated>node -e "const fs = require('fs'); const ts = fs.readFileSync('apps/web/src/components/tab-shell/tab-state.ts','utf8'); if (!/walkthrough.openTabIds.v1/.test(ts) || !/throw new RangeError/.test(ts) || !/loadTabsFromStorage/.test(ts) || !/useTabState/.test(ts) || !/openWalkthrough/.test(ts) || !/closeTab/.test(ts)) { console.error('tab-state.ts missing required exports/strings'); process.exit(1); } const rp = fs.readFileSync('apps/web/src/components/tab-shell/restore-prompt.tsx','utf8'); if (!/Reopen your tabs\\?/.test(rp) || !/You had .* open last time/.test(rp) || !/Reopen tabs/.test(rp) || !/Just Home/.test(rp) || !/data-testid=\"restore-prompt\"/.test(rp)) { console.error('restore-prompt.tsx missing required copy'); process.exit(1); } const am = fs.readFileSync('apps/web/src/components/tab-shell/avatar-menu.tsx','utf8'); if (!/signOutAction/.test(am) || !/data-testid=\"avatar-menu\"/.test(am) || !/Sign out/.test(am)) { console.error('avatar-menu.tsx missing required exports/strings'); process.exit(1); } console.log('OK tab-state + restore-prompt + avatar-menu'); " && npm --workspace=@walkthrough/web run typecheck</automated>
  </verify>
  <done>
    - `tab-state.ts` exports `STORAGE_KEY`, `TabId`, `TabState`, `loadTabsFromStorage`, `useTabState`; uses `walkthrough.openTabIds.v1` key; has `default: throw new RangeError(...)` arms in both the loadTabsFromStorage switch and the closeTab switch.
    - `restore-prompt.tsx` renders the verbatim UI-SPEC copy with `data-testid="restore-prompt"`.
    - `avatar-menu.tsx` lifts the `<form action={signOutAction}>` pattern, has click-outside-to-close behavior, has `data-testid="avatar-menu"`.
    - `npm --workspace=@walkthrough/web run typecheck` exits 0.
  </done>
</task>

<task type="auto">
  <name>Task 2: Write tab-pill.tsx, tab-strip.tsx, tab-shell.tsx, tab-shell-wrapper.tsx</name>
  <files>apps/web/src/components/tab-shell/tab-pill.tsx, apps/web/src/components/tab-shell/tab-strip.tsx, apps/web/src/components/tab-shell/tab-shell.tsx, apps/web/src/components/tab-shell/tab-shell-wrapper.tsx</files>
  <read_first>
    - apps/web/src/components/tab-shell/tab-state.ts (just written by Task 1 — confirm signatures match `<interfaces>`)
    - apps/web/src/components/tab-shell/restore-prompt.tsx (just written)
    - apps/web/src/components/tab-shell/avatar-menu.tsx (just written)
    - .planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md §"Tab pill states" (idle / inactive-hover / active / closing)
    - .planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md §"Tab strip" copy table (Home label "Home" with ⌂ glyph; walkthrough close aria-label "Close tab")
    - .planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md §"Page composition" ASCII diagram (tab strip 36px above 52px top bar)
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Pattern 1" lines 285-358 (Drawboard parity — Home pinned leftmost, no X; walkthrough tabs hover-X; URL is best-effort via history.pushState)
    - .planning/phases/02-web-viewer-shell-format-support/02-PATTERNS.md §"apps/web/src/components/tab-shell/tab-shell.tsx"
    - apps/web/src/lib/auth.ts (`CurrentUser` shape — used by TabShellWrapper Server Component)
  </read_first>
  <action>
    **Step 1 — Write `apps/web/src/components/tab-shell/tab-pill.tsx`.**

    `'use client'`. Pure presentational. Receives `{ tab, isActive, onActivate, onClose? }`. Uses the runtime-default switch arm pattern.

    ```tsx
    "use client";

    import type { TabId } from "./tab-state";

    type Props = {
      tab: TabId;
      isActive: boolean;
      onActivate: () => void;
      onClose?: () => void;
    };

    export function TabPill({ tab, isActive, onActivate, onClose }: Props) {
      const baseClasses =
        "relative flex h-9 min-w-0 items-center gap-2 px-3 text-[12px] truncate transition-colors";
      const activeClasses = isActive
        ? "bg-[var(--bg-tab-active)] text-[var(--text-primary)] border-b-2 border-[var(--accent)]"
        : "bg-[var(--bg-chrome)] text-[var(--text-muted)] hover:bg-[var(--bg-elev-1)] hover:text-[var(--text-secondary)] border-r border-[var(--border-1)]";

      switch (tab.kind) {
        case "home":
          return (
            <button
              type="button"
              data-testid="tab-pill-home"
              data-active={isActive}
              onClick={onActivate}
              className={`${baseClasses} ${activeClasses} w-[88px]`}
              aria-label="Home tab"
            >
              <span className="text-[14px]" aria-hidden="true">⌂</span>
              <span>Home</span>
            </button>
          );

        case "walkthrough":
          return (
            <div
              data-testid="tab-pill-walkthrough"
              data-walkthrough-id={tab.walkthroughId}
              data-active={isActive}
              className={`${baseClasses} ${activeClasses} group w-[200px]`}
            >
              <button
                type="button"
                onClick={onActivate}
                className="min-w-0 flex-1 text-left truncate"
              >
                {tab.name || "Walkthrough"}
              </button>
              {onClose ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onClose();
                  }}
                  aria-label="Close tab"
                  className={`shrink-0 rounded p-1 text-[var(--text-muted)] transition-opacity hover:bg-[var(--bg-elev-2)] ${
                    isActive ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                  }`}
                >
                  ×
                </button>
              ) : null}
            </div>
          );

        default: {
          const _exhaustive: never = tab;
          throw new RangeError(`Unknown tab kind: ${JSON.stringify(_exhaustive)}`);
        }
      }
    }
    ```

    The `data-active` attribute + `data-testid="tab-pill-home" / "tab-pill-walkthrough"` markers are required so Plan 05 acceptance can grep them.

    **Step 2 — Write `apps/web/src/components/tab-shell/tab-strip.tsx`.**

    `'use client'`. Pure rendering layer for a list of `TabPill` + the avatar menu on the far right. Receives the tab state plus the action callbacks.

    ```tsx
    "use client";

    import type { TabState, TabActions, TabId } from "./tab-state";
    import { TabPill } from "./tab-pill";
    import { AvatarMenu } from "./avatar-menu";

    type Props = {
      state: TabState;
      actions: TabActions;
      user: { id: string; email: string | null };
      onActivateHome: () => void;
      onActivateWalkthrough: (walkthroughId: string, index: number) => void;
    };

    export function TabStrip({ state, actions, user, onActivateHome, onActivateWalkthrough }: Props) {
      return (
        <div
          data-testid="tab-strip"
          className="flex h-9 items-center justify-between border-b border-[var(--border-1)] bg-[var(--bg-chrome)] pr-3"
        >
          <div className="flex h-9 min-w-0 items-stretch overflow-x-auto">
            {state.tabs.map((tab, i) => {
              const isActive = i === state.activeIndex;
              const onActivate = () => {
                actions.setActive(i);
                if (tab.kind === "home") {
                  onActivateHome();
                } else if (tab.kind === "walkthrough") {
                  onActivateWalkthrough(tab.walkthroughId, i);
                }
              };
              const onClose =
                tab.kind === "walkthrough"
                  ? () => {
                      actions.closeTab(i);
                      // After closing, ensure the URL reflects the now-active tab.
                      // The tab-shell parent listens for state changes and pushes URLs.
                    }
                  : undefined;
              return (
                <TabPill
                  key={tab.kind === "home" ? "home" : (tab as Extract<TabId, { kind: "walkthrough" }>).walkthroughId}
                  tab={tab}
                  isActive={isActive}
                  onActivate={onActivate}
                  onClose={onClose}
                />
              );
            })}
          </div>
          <AvatarMenu user={user} />
        </div>
      );
    }
    ```

    **Step 3 — Write `apps/web/src/components/tab-shell/tab-shell.tsx`.**

    `'use client'`. The orchestrator. Reads localStorage on mount, hosts the `useTabState` hook, listens for the `walkthrough.open` and `walkthrough.renamed` and `walkthrough.close` window events, dispatches URL updates via `history.pushState`. Sets `window.__walkthroughTabShellMounted = true` on mount (Plan 02's HomeTabContent uses this as a signal).

    ```tsx
    "use client";

    import { useEffect, useState } from "react";
    import { useRouter } from "next/navigation";
    import {
      loadTabsFromStorage,
      useTabState,
      type TabId,
    } from "./tab-state";
    import { TabStrip } from "./tab-strip";
    import { RestorePrompt } from "./restore-prompt";

    type Props = {
      user: { id: string; email: string | null };
      children: React.ReactNode;
    };

    declare global {
      interface Window {
        __walkthroughTabShellMounted?: boolean;
      }
      interface WindowEventMap {
        "walkthrough.open": CustomEvent<{ walkthroughId: string; name: string }>;
        "walkthrough.renamed": CustomEvent<{ walkthroughId: string; name: string }>;
        "walkthrough.close": CustomEvent<{ walkthroughId: string }>;
      }
    }

    export function TabShell({ user, children }: Props) {
      const [initialTabs] = useState<TabId[]>(() => {
        // SSR guard — this runs once on client mount only because the parent
        // <TabShellWrapper> RSC guarantees we never SSR this component
        // (the `<TabShell>` itself is mounted on the client; the children RSC
        //  is rendered server-side and passed as a prop).
        if (typeof window === "undefined") return [{ kind: "home" }];

        // Synthesize a deep-link tab if user landed on /walkthroughs/<id>
        const path = window.location.pathname;
        const match = path.match(/^\/walkthroughs\/([^/?#]+)/);
        const stored = loadTabsFromStorage();
        if (match) {
          const id = match[1];
          if (!stored.some((t) => t.kind === "walkthrough" && t.walkthroughId === id)) {
            stored.push({ kind: "walkthrough", walkthroughId: id, name: "Walkthrough" });
          }
        }
        return stored;
      });

      const tab = useTabState(initialTabs);
      const router = useRouter();

      // Set the global flag so HomeTabContent's fallback can detect tab-shell ownership.
      useEffect(() => {
        window.__walkthroughTabShellMounted = true;
        return () => {
          window.__walkthroughTabShellMounted = false;
        };
      }, []);

      // Listen for walkthrough.open events from HomeTabContent / upload success.
      useEffect(() => {
        function onOpen(e: CustomEvent<{ walkthroughId: string; name: string }>) {
          tab.openWalkthrough(e.detail.walkthroughId, e.detail.name);
          router.push(`/walkthroughs/${e.detail.walkthroughId}`);
        }
        function onRenamed(e: CustomEvent<{ walkthroughId: string; name: string }>) {
          // Find the tab and update its name (no openWalkthrough — this is just a label refresh)
          const idx = tab.tabs.findIndex(
            (t) => t.kind === "walkthrough" && t.walkthroughId === e.detail.walkthroughId,
          );
          if (idx >= 0) {
            // The hook does not expose a "renameTab" — we trigger a re-open which
            // focuses-existing per D-02 and updates the cached name.
            tab.openWalkthrough(e.detail.walkthroughId, e.detail.name);
          }
        }
        function onClose(e: CustomEvent<{ walkthroughId: string }>) {
          const idx = tab.tabs.findIndex(
            (t) => t.kind === "walkthrough" && t.walkthroughId === e.detail.walkthroughId,
          );
          if (idx >= 0) tab.closeTab(idx);
        }
        window.addEventListener("walkthrough.open", onOpen);
        window.addEventListener("walkthrough.renamed", onRenamed);
        window.addEventListener("walkthrough.close", onClose);
        return () => {
          window.removeEventListener("walkthrough.open", onOpen);
          window.removeEventListener("walkthrough.renamed", onRenamed);
          window.removeEventListener("walkthrough.close", onClose);
        };
      }, [tab, router]);

      function activateHome() {
        router.push("/");
      }
      function activateWalkthrough(walkthroughId: string, _index: number) {
        router.push(`/walkthroughs/${walkthroughId}`);
      }

      return (
        <div data-testid="tab-shell" className="flex min-h-screen flex-col bg-[var(--bg-canvas)]">
          {tab.showRestorePrompt ? (
            <RestorePrompt
              tabCount={tab.restoreTabCount}
              onAccept={() => {
                tab.acceptRestore();
                // After restore, jump to the leftmost walkthrough tab if any
                const firstWalkthrough = initialTabs.find((t) => t.kind === "walkthrough");
                if (firstWalkthrough && firstWalkthrough.kind === "walkthrough") {
                  router.push(`/walkthroughs/${firstWalkthrough.walkthroughId}`);
                }
              }}
              onDecline={() => {
                tab.declineRestore();
                router.push("/");
              }}
            />
          ) : null}
          <TabStrip
            state={{ tabs: tab.tabs, activeIndex: tab.activeIndex }}
            actions={{
              openWalkthrough: tab.openWalkthrough,
              closeTab: tab.closeTab,
              setActive: tab.setActive,
            }}
            user={user}
            onActivateHome={activateHome}
            onActivateWalkthrough={activateWalkthrough}
          />
          <div className="flex-1 min-h-0">{children}</div>
        </div>
      );
    }
    ```

    Note: `next/navigation`'s `useRouter().push()` is the Next 16 way to trigger a soft URL update + RSC fetch. It plays correctly with App Router; it does NOT do a full reload. The route's RSC will re-render server-side and stream into the `{children}` slot.

    **Step 4 — Write `apps/web/src/components/tab-shell/tab-shell-wrapper.tsx`.**

    Server Component (NO `'use client'`). Forwards the user prop into `<TabShell>`.

    ```tsx
    import type { CurrentUser } from "@/lib/auth";
    import { TabShell } from "./tab-shell";

    type Props = {
      user: CurrentUser;
      children: React.ReactNode;
    };

    export function TabShellWrapper({ user, children }: Props) {
      return (
        <TabShell user={{ id: user.id, email: user.email ?? null }}>
          {children}
        </TabShell>
      );
    }
    ```
  </action>
  <verify>
    <automated>node -e "const fs = require('fs'); const tp = fs.readFileSync('apps/web/src/components/tab-shell/tab-pill.tsx','utf8'); if (!/data-testid=\"tab-pill-home\"/.test(tp) || !/data-testid=\"tab-pill-walkthrough\"/.test(tp) || !/Close tab/.test(tp) || !/throw new RangeError/.test(tp) || !/⌂/.test(tp)) { console.error('tab-pill.tsx missing required attrs/copy/glyph'); process.exit(1); } const tstrip = fs.readFileSync('apps/web/src/components/tab-shell/tab-strip.tsx','utf8'); if (!/data-testid=\"tab-strip\"/.test(tstrip) || !/AvatarMenu/.test(tstrip) || !/TabPill/.test(tstrip)) { console.error('tab-strip.tsx missing required imports/attrs'); process.exit(1); } const ts = fs.readFileSync('apps/web/src/components/tab-shell/tab-shell.tsx','utf8'); if (!/data-testid=\"tab-shell\"/.test(ts) || !/walkthrough.open/.test(ts) || !/walkthrough.renamed/.test(ts) || !/walkthrough.close/.test(ts) || !/__walkthroughTabShellMounted/.test(ts) || !/loadTabsFromStorage/.test(ts) || !/useRouter/.test(ts)) { console.error('tab-shell.tsx missing required event listeners / globals / loaders'); process.exit(1); } const tw = fs.readFileSync('apps/web/src/components/tab-shell/tab-shell-wrapper.tsx','utf8'); if (!/TabShell/.test(tw) || /'use client'/.test(tw) || /\"use client\"/.test(tw)) { console.error('tab-shell-wrapper.tsx must be a Server Component (no use client)'); process.exit(1); } console.log('OK tab-pill + tab-strip + tab-shell + tab-shell-wrapper'); " && npm --workspace=@walkthrough/web run typecheck</automated>
  </verify>
  <done>
    - `tab-pill.tsx` renders both Home (with ⌂ glyph) and Walkthrough variants, has `data-testid` markers, has `default: throw new RangeError(...)` arm.
    - `tab-strip.tsx` composes `TabPill` array + `AvatarMenu` on far right; has horizontal-scroll overflow handling.
    - `tab-shell.tsx` reads localStorage on mount, synthesizes deep-link tab from URL, listens for all three custom events, sets `window.__walkthroughTabShellMounted` flag, uses `useRouter().push` for URL sync.
    - `tab-shell-wrapper.tsx` is a Server Component (no `'use client'` directive).
    - `npm --workspace=@walkthrough/web run typecheck` exits 0.
  </done>
</task>

<task type="auto">
  <name>Task 3: Modify apps/web/src/app/layout.tsx — async RSC, conditional TabShellWrapper, dark theme</name>
  <files>apps/web/src/app/layout.tsx</files>
  <read_first>
    - apps/web/src/app/layout.tsx (full current file — keep `Geist`/`Geist_Mono` font setup, `metadata` export, `suppressHydrationWarning`)
    - apps/web/src/lib/auth.ts (`getCurrentUser` returns `CurrentUser | null`)
    - apps/web/src/components/tab-shell/tab-shell-wrapper.tsx (just written by Task 2)
    - .planning/phases/02-web-viewer-shell-format-support/02-RESEARCH.md §"Q9" lines 1130-1148 (the layout.tsx implementation sketch)
    - .planning/phases/02-web-viewer-shell-format-support/02-UI-SPEC.md §"Color" → "Surfaces" (`--bg-canvas: #0f1115`)
    - .planning/phases/02-web-viewer-shell-format-support/02-PATTERNS.md §"apps/web/src/app/layout.tsx (layout — modify)"
  </read_first>
  <action>
    Edit `apps/web/src/app/layout.tsx`. Make the function `async`, fetch `getCurrentUser`, conditionally wrap `children` in `<TabShellWrapper>`. Recolor body to dark theme.

    ```tsx
    import type { Metadata } from "next";
    import { Geist, Geist_Mono } from "next/font/google";
    import { getCurrentUser } from "@/lib/auth";
    import { TabShellWrapper } from "@/components/tab-shell/tab-shell-wrapper";
    import "./globals.css";

    const geistSans = Geist({
      variable: "--font-geist-sans",
      subsets: ["latin"],
    });

    const geistMono = Geist_Mono({
      variable: "--font-geist-mono",
      subsets: ["latin"],
    });

    export const metadata: Metadata = {
      title: "Walkthrough",
      description: "Capture site visits as spatial records, not scattered files.",
    };

    export default async function RootLayout({
      children,
    }: Readonly<{ children: React.ReactNode }>) {
      const user = await getCurrentUser();

      return (
        <html
          lang="en"
          className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
          suppressHydrationWarning
        >
          <body
            suppressHydrationWarning
            className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]"
          >
            {user ? (
              <TabShellWrapper user={user}>{children}</TabShellWrapper>
            ) : (
              children
            )}
          </body>
        </html>
      );
    }
    ```

    Notes:
    - Keep `import "./globals.css";` (Plan 01 created this file).
    - Keep `Geist` and `Geist_Mono` font setup verbatim — locked carry-forward per CONTEXT.md `<canonical_refs>` § Locked contracts.
    - Keep `suppressHydrationWarning` on both `<html>` and `<body>` (existing Phase 1 carry-forward).
    - Update `metadata.title` to a more meaningful value than the default (UI-SPEC: tab title should be "Walkthrough").
    - The body's `min-h-screen` (not `flex flex-col` like the legacy file) lets the `<TabShell>`'s own layout primitives take over for authed sessions.
  </action>
  <verify>
    <automated>node -e "const c = require('fs').readFileSync('apps/web/src/app/layout.tsx','utf8'); if (!/export default async function RootLayout/.test(c)) { console.error('layout.tsx must be async (RSC fetches user)'); process.exit(1); } if (!/getCurrentUser/.test(c) || !/TabShellWrapper/.test(c)) { console.error('layout.tsx missing TabShellWrapper integration'); process.exit(1); } if (!/var\\(--bg-canvas\\)/.test(c)) { console.error('layout.tsx missing dark-theme bg token'); process.exit(1); } if (!/suppressHydrationWarning/.test(c)) { console.error('layout.tsx must keep suppressHydrationWarning'); process.exit(1); } console.log('OK layout.tsx'); " && npm --workspace=@walkthrough/web run typecheck && npm --workspace=@walkthrough/web run lint</automated>
  </verify>
  <done>
    - `apps/web/src/app/layout.tsx` is `async`, fetches `getCurrentUser()`, conditionally wraps `children` in `<TabShellWrapper>`.
    - Body is recolored to `bg-[var(--bg-canvas)] text-[var(--text-primary)]`.
    - `metadata.title` is `"Walkthrough"`.
    - Font setup + `suppressHydrationWarning` preserved.
    - `npm --workspace=@walkthrough/web run typecheck` and `lint` both exit 0.
  </done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| Browser localStorage → tab-state hook | Untrusted JSON stored in user's browser. Future malicious extensions could rewrite the value to inject malformed tab IDs. |
| URL deep-link → tab-shell synthesizes a tab | The `/walkthroughs/<id>` segment is captured as a tab regardless of whether the walkthrough exists or the user has access. |
| `walkthrough.open` CustomEvent on window | Any in-window code can dispatch this — but the tab shell only consumes `walkthroughId` (string) for the tab pill label; navigation via `router.push` triggers the deep-link RSC which performs the auth+ownership check. |
| <form action={signOutAction}> | Server Action invocation. CSRF protection is built into Server Actions in Next 16 via Origin header check. |

## STRIDE Threat Register

| Threat ID | Category | Component | Disposition | Mitigation Plan |
|-----------|----------|-----------|-------------|-----------------|
| T-02-03-01 | T (Tampering) | localStorage `walkthrough.openTabIds.v1` | mitigate | `loadTabsFromStorage` validates structure: array → object-with-kind → switch on kind → drop unknown variants. The `default` arm in the switch silently skips malformed entries (unlike the closeTab switch which throws — different semantics: load is recovery, mutation is invariant). Pitfall 9 fall-back to home-only on JSON.parse error. |
| T-02-03-02 | I (Information disclosure) | Tab pill name (cached label) | accept | The tab pill name is a **denormalized cache** of the walkthrough's name at openTime. If the user renames the walkthrough, the canonical name comes from the deep-link RSC; the tab pill updates via the `walkthrough.renamed` event Plan 04 dispatches. Stale name in the pill is a UX issue, not a security issue. |
| T-02-03-03 | E (Elevation of privilege) | Deep-link `/walkthroughs/<id>` synthesizes a tab even if user lacks access | mitigate | The tab pill renders a label, but the tab CONTENT (rendered as `children`) is the route's RSC. That RSC (Plan 04) calls `getWalkthroughDetails(id)` which goes through Supabase RLS — unauthorized users get null and the page renders `notFound()`. Tab shell does NOT make any DB calls; it's pure UI state. |
| T-02-03-04 | D (Denial of service) | Unbounded number of walkthrough tabs in localStorage | accept | A user could programmatically open thousands of tabs. localStorage has a per-origin quota (~5MB) — at ~80 bytes per tab entry, the cap is ~60K tabs. Real users open <20. This phase accepts no upper limit; if it becomes a problem, add `MAX_TABS = 50` in tab-state.ts. |
| T-02-03-05 | S (Spoofing) | `walkthrough.open` event dispatch | accept | In-window only; no postMessage / cross-frame exposure. A malicious browser extension could dispatch the event but already has full DOM access. The route's RSC enforces auth/ownership when the URL changes via `router.push`. |
| T-02-03-06 | T (Tampering) | URL → tab synthesis on mount | mitigate | The URL match `/^\/walkthroughs\/([^/?#]+)/` extracts only path segments — no query/fragment injection. The captured ID is passed verbatim to the tab pill; the deep-link RSC validates via Supabase RLS. No HTML/JSX interpolation of the ID into innerHTML. |
| T-02-03-07 | E (Elevation of privilege) | AvatarMenu sign-out form | mitigate | Reuses the existing `signOutAction` Server Action which is locked carry-forward. Server Actions in Next 16 have built-in CSRF via Origin header check. |
| T-02-03-08 | I (Information disclosure) | User email in avatar menu panel | accept | The user's own email; rendered only in their own browser. No cross-tenant leak. |
</threat_model>

<verification>
1. `npm --workspace=@walkthrough/web run typecheck` exits 0.
2. `npm --workspace=@walkthrough/web run lint` exits 0.
3. `grep -nR "walkthrough.openTabIds.v1" apps/web/src/components/tab-shell/` finds the storage key in `tab-state.ts`.
4. `grep -nR "throw new RangeError" apps/web/src/components/tab-shell/` finds at minimum 2 instances (loadTabsFromStorage and closeTab; tab-pill switch is a third).
5. `grep -n "TabShellWrapper" apps/web/src/app/layout.tsx` finds the conditional render.
6. `grep -n "__walkthroughTabShellMounted" apps/web/src/components/tab-shell/tab-shell.tsx` finds both the assignment and the cleanup.
7. Manual smoke (deferred to Plan 05): in dev server, sign in → see tab strip with Home tab + avatar; click a walkthrough card → see new tab open + URL update to `/walkthroughs/<id>`; refresh → see restore prompt; click "Just Home" → see only Home tab.
</verification>

<success_criteria>
- Seven new tab-shell files exist + `apps/web/src/app/layout.tsx` is updated to async RSC with conditional `<TabShellWrapper>`.
- `useTabState` hook delivers all five behaviors from D-01..D-04: Home pinned + uncloseable; walkthrough hover-X close; focus-existing on duplicate-open; localStorage persistence at versioned key; restore prompt blocking modal on reload.
- All `tab.kind` switches have a `default: throw new RangeError(...)` arm closing the Phase 1 anti-pattern.
- `window.__walkthroughTabShellMounted` is set + cleaned up properly so Plan 02's HomeTabContent can detect tab-shell ownership.
- AvatarMenu replaces the legacy `<AppHeader>` with a click-outside-closes dropdown that retains the `<form action={signOutAction}>` Server Action pattern.
- All copy is verbatim from UI-SPEC: "Home", "Reopen your tabs?", "You had {N} walkthroughs open last time.", "Reopen tabs", "Just Home", aria-label "Close tab".
- Tab strip is 36px high; Home tab is 88px wide with ⌂ glyph; walkthrough tabs are 200px wide with truncation; active tab has 2px accent bottom-bleed.
- `npm --workspace=@walkthrough/web run typecheck` and `lint` both exit 0.
</success_criteria>

<output>
After completion, create `.planning/phases/02-web-viewer-shell-format-support/02-03-SUMMARY.md` recording:
- The localStorage key + JSON shape with one example.
- The exact custom-event names this plan uses (`walkthrough.open`, `walkthrough.renamed`, `walkthrough.close`).
- The window-global flag name (`__walkthroughTabShellMounted`).
- The `aria-label` strings for accessibility (User menu, Close tab, Home tab).
- Any drift from RESEARCH.md §Pattern 1 (e.g., if you added MAX_TABS or other bounds).
</output>
</content>
</invoke>