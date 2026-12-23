"use client";

/** The sign-in page's address, with the way back to the page open now. */
export function signInHref(view?: "create"): string {
  const query = new URLSearchParams();
  if (view) query.set("view", view);
  query.set("next", `${window.location.pathname}${window.location.search}`);
  return `/auth?${query.toString()}`;
}

/** Go and sign in, from a menu row or a toast. */
export function goSignIn() {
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
        event.currentTarget.href = signInHref(view);
      }}
    >
      {children}
    </a>
  );
}
