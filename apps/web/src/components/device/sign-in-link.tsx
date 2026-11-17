"use client";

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
        const query = new URLSearchParams();
        if (view) query.set("view", view);
        query.set("next", `${window.location.pathname}${window.location.search}`);
        event.currentTarget.href = `/auth?${query.toString()}`;
      }}
    >
      {children}
    </a>
  );
}
