"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DeviceCacheReset } from "@/components/device-cache-reset";
import { safeNextPath } from "@/lib/auth-redirect";
import { QuietLoading } from "@/components/skeleton/quiet-loading";
import Link from "@/lib/web-runtime/link";
import { useSearchParams } from "@/lib/web-runtime/navigation";
import { WalkthroughLogo } from "@/components/brand/WalkthroughLogo";
import { accountsUrl, usesAccountsPage, type AccountsPage, type AccountsReason } from "@/vendor/survey-home/kalvoeAccounts";
import type { AuthView } from "./auth-card";
import { AUTH_CARD, AUTH_COLUMN, AUTH_ERROR, AUTH_PAGE, AUTH_PRIMARY, AUTH_TITLE } from "./auth-look";
import { keepNoAccountChoice } from "./sign-in-dialog-host";

/**
 * Sign in on the one Kal Voe page, accounts.kalvoe.com (KAL-1057), in place of
 * a form of Walkthru's own. /auth stays the address the app, the server and
 * old links use; in a browser on kalvoe.com it only sends the person on.
 */

const PAGES: Partial<Record<AuthView, AccountsPage>> = { create: "create", forgot: "forgot" };

/** The accounts page's address for a view of Walkthru's sign-in, coming back to `next`. */
export function accountsHref(
  view: string | null | undefined,
  next: string,
  options: { noAccount?: boolean; company?: string; reason?: AccountsReason } = {},
): string {
  // The sign-in page is never the way back.
  const back = safeNextPath(next).startsWith("/auth") ? "/" : safeNextPath(next);
  return accountsUrl(PAGES[view as AuthView] ?? "signIn", {
    ...options,
    returnTo: new URL(back, window.location.origin).toString(),
  });
}

/** Teams signs in from a window of its own, which has to stay on Walkthru. */
export function signsInOnAccountsPage(next = "/"): boolean {
  return usesAccountsPage() && !/^\/teams(?:[/?#]|$)/.test(next);
}

function reasonFor(notice: string | null): AccountsReason | undefined {
  if (!notice) return undefined;
  if (/sign-in expired/i.test(notice)) return "expired";
  if (/email is confirmed/i.test(notice)) return "confirmed";
  return undefined;
}

/** /auth on kalvoe.com: straight on, unless something went wrong and says so. */
export function AccountsSignIn() {
  const params = useSearchParams();
  const error = params.get("error");
  const view = params.get("view");
  const next = safeNextPath(params.get("next") ?? undefined);
  const href = useMemo(
    () => accountsHref(view, next, {
      noAccount: next === "/",
      company: view === "company" ? params.get("domain") ?? "" : "",
      reason: reasonFor(params.get("notice")),
    }),
    [view, next, params],
  );
  useEffect(() => {
    if (error) return;
    if (next === "/") keepNoAccountChoice();
    window.location.replace(href);
  }, [error, href, next]);

  if (!error) return <><DeviceCacheReset /><QuietLoading label="Opening sign-in" /></>;
  return (
    <main className={AUTH_PAGE}>
      <DeviceCacheReset />
      <div className={AUTH_COLUMN}>
        <Link href="/" aria-label="Walkthru home" className="mb-5 inline-flex self-center rounded-[6px] p-1 text-[var(--ink)]">
          <WalkthroughLogo size={24} />
        </Link>
        <section className={AUTH_CARD}>
          <h1 className={AUTH_TITLE}>{view === "forgot" ? "Reset your password" : "Sign in"}</h1>
          <p role="alert" className={AUTH_ERROR}>{error}</p>
          <a href={href} className={AUTH_PRIMARY} data-state-control>
            {view === "forgot" ? "Get a new link" : "Sign in"}
          </a>
        </section>
      </div>
    </main>
  );
}

/**
 * In place of the "Welcome back" dialog over Home. The choice to go on with no
 * account is kept first, so Back from the page shows Home and not this again.
 */
export function useAccountsHandOff(
  asked: { view?: AuthView } | null,
  { next, onLeave }: { next: () => string; onLeave: () => void },
) {
  const latest = useRef({ next, onLeave });
  useEffect(() => {
    latest.current = { next, onLeave };
  });
  const [here] = useState(() => usesAccountsPage());
  useEffect(() => {
    if (!here || !asked) return;
    const { next: nextPage, onLeave: leaving } = latest.current;
    const href = accountsHref(asked.view, nextPage(), { noAccount: true });
    leaving();
    window.location.assign(href);
  }, [here, asked]);
  return here;
}
