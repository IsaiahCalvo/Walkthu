"use client";

// SHARE-01 / SHARE-02 — Viewer mode context.
//
// The viewer renders in two modes:
//   - "edit"     — owner-authenticated session. Full toolbar, place-node, all
//                  delete/add affordances visible. The default.
//   - "readonly" — public share-link session (/shared/<token>). Toolbar shows
//                  only Select / Pan + Zoom controls. No place-node, no
//                  recording, no delete buttons, no add buttons in popup or
//                  sidebar. Mutations are still gated server-side via
//                  requireUser() in every action — readonly UI is the
//                 user-facing affordance hide.
//
// A single context provider at the root of WalkthroughViewer threads `mode`
// to every nested component without prop-drilling. The default value is
// "edit" so any consumer mounted outside the provider behaves like the owner
// session — keeps the contract for tests / Storybook / one-off renders.
//
// Diagnostic seam `[share:readonly-mutation-blocked]` fires from
// `useGuardMutationInReadonly()` if a mutation is attempted while in
// readonly. Stripped at next phase close per
// memory/feedback_debug_when_asking_test.md.

import { createContext, useContext } from "react";
import type { SharedLinkData } from "@/lib/pdf-export/shared-link-source";

export type ViewerMode = "edit" | "readonly";

export type ViewerModeContextValue = {
  mode: ViewerMode;
  /** ISO date string when the share link was created (display only). */
  shareCreatedAt?: string | null;
  /** ISO date string when the share link expires; null = never. */
  shareExpiresAt?: string | null;
  /**
   * A PDF opened with no account (KAL-666): it lives in this browser only.
   * Marks, pages and export work; anything that needs an account says so.
   */
  deviceFile?: boolean;
  /** Read-only because a Viewer invite shared the walk (#645), not a public link. */
  invite?: boolean;
  /** Read-only because the document is locked (KAL-1001): it still shares. */
  locked?: boolean;
  /** Here through an Editor invite (#645): edits, but only the owner shares. */
  editInvite?: boolean;
  /** A public view-only link: what the page was sent. Its exports are made from this. */
  sharedLink?: SharedLinkData;
};

const ViewerModeContext = createContext<ViewerModeContextValue>({
  mode: "edit",
});

export const ViewerModeProvider = ViewerModeContext.Provider;

export function useViewerMode(): ViewerModeContextValue {
  return useContext(ViewerModeContext);
}

export function useIsDeviceFile(): boolean {
  return useContext(ViewerModeContext).deviceFile === true;
}

export function useIsReadonly(): boolean {
  return useContext(ViewerModeContext).mode === "readonly";
}

/**
 * Defensive guard: if invoked while in readonly mode, logs a
 * `[share:readonly-mutation-blocked]` warning and returns true (caller should
 * bail). Mutation actions are already blocked server-side by requireUser(),
 * so this is purely belt-and-suspenders for the in-browser UI.
 */
export function shouldBlockMutationInReadonly(
  mode: ViewerMode,
  attemptedAction: string,
): boolean {
  if (mode === "readonly") {
    if (typeof console !== "undefined") {
      console.warn("[share:readonly-mutation-blocked]", { attemptedAction });
    }
    return true;
  }
  return false;
}
