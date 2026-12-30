"use client";

import { signInDialog } from "@/components/auth/sign-in-dialog-host";
import { askShellToSignIn } from "@/lib/native-shell-session";
import { fileIdFromLocation } from "./file-address";

/** This page, to come back to. A file kept on this device comes back at /try,
 * the page that moves it into the account. */
function hereAddress(): string {
  const file = fileIdFromLocation();
  return file ? `/try?file=${file}` : `${window.location.pathname}${window.location.search}`;
}

/** The sign-in page's address, with the way back to the page open now. */
export function signInHref(view?: "create"): string {
  const query = new URLSearchParams();
  if (view) query.set("view", view);
  query.set("next", hereAddress());
  return `/auth?${query.toString()}`;
}

/** Go and sign in, from a menu row or a toast. */
export function goSignIn() {
  // The phone app has its own sign-in screen.
  if (askShellToSignIn(hereAddress())) return;
  openSignIn();
}

/** "Sign in to save to your account" on a kept file: that file moves in at
 * once after the phone app's own sign-in. */
export function signInToSave(id: string) {
  if (askShellToSignIn(`/try?file=${id}`)) return;
  openSignIn();
}

function openSignIn() {
  if (signInDialog.open) {
    signInDialog.open();
    return;
  }
  window.location.assign(signInHref());
}

/**
 * Sign in, then come back to this page, so the file open here can move into
 * the account (KAL-673). The page is read on click because the no-account
 * page changes `?file=` without a render here.
 */
export function SignInLink({
  className,
  children = "Sign in",
  view,
}: {
  className?: string;
  children?: React.ReactNode;
  view?: "create";
}) {
  const base = view ? `/auth?view=${view}` : "/auth";
  return (
    <a
      href={base}
      className={className}
      onClick={(event) => {
        if (askShellToSignIn(hereAddress())) {
          event.preventDefault();
          return;
        }
        // Over Home, unless asked for a new tab.
        if (signInDialog.open && !(event.metaKey || event.ctrlKey || event.shiftKey)) {
          event.preventDefault();
          signInDialog.open(view);
          return;
        }
        event.currentTarget.href = signInHref(view);
      }}
    >
      {children}
    </a>
  );
}
