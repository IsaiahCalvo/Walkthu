// Company sign-in (SAML single sign-on through Supabase Auth's signInWithSSO),
// the same rules as Survey's src/utils/companySignIn.js. A company's owner
// sets it up in Survey; Walkthru shares the accounts, so it only signs in.

type RpcResult = { data: unknown; error: unknown };
type RpcClient = {
  schema: (name: string) => {
    rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<RpcResult>;
  };
};

/**
 * People type a work email ("jane@acme.com"), a bare domain, or paste a URL.
 * Supabase matches the registered company by bare domain, so reduce all of
 * those to "acme.com". Empty when it can't be a domain.
 */
export function companyDomainFrom(input: unknown): string {
  let value = String(input ?? "").trim().toLowerCase();
  if (!value) return "";
  const at = value.lastIndexOf("@");
  if (at !== -1) value = value.slice(at + 1);
  value = value.replace(/^[a-z][a-z0-9+.-]*:\/\//, "").replace(/^www\./, "");
  value = value.split(/[/?#:]/)[0].replace(/\.+$/, "");
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(value) ? value : "";
}

/**
 * Supabase answers saml_provider_disabled while company sign-in is off for
 * the project, and sso_provider_not_found when no company is set up for the
 * domain. The person can't fix either, so say what to do instead.
 */
export function companySignInErrorMessage(error: unknown, domain: string): string {
  const e = (error ?? {}) as { code?: unknown; error_code?: unknown; message?: unknown };
  const code = String(e.code ?? e.error_code ?? "");
  const text = String(e.message ?? "");
  const notSetUp =
    code === "saml_provider_disabled" ||
    code === "sso_provider_not_found" ||
    /saml 2\.0 is disabled|no sso provider/i.test(text);
  if (notSetUp) {
    const who = domain ? ` for ${domain}` : "";
    return `Company sign-in isn't set up${who} yet. Your company's owner sets it up in Survey, under Company. Sign in with your email for now.`;
  }
  return "Company sign-in didn't work. Try again.";
}

export function companySignInRequiredMessage(domain: string): string {
  return `${domain ? `${domain} asks` : "Your company asks"} you to sign in with your work account. Continue with company sign-in below.`;
}

/**
 * Must this email sign in through its company? Any error answers no, so a
 * hiccup never blocks a password sign-in (Survey's server hook still holds).
 */
export async function companySignInRequiredFor(
  supabase: RpcClient,
  email: string,
): Promise<boolean> {
  if (!email.includes("@")) return false;
  try {
    const { data, error } = await supabase
      .schema("public")
      .rpc("sso_required_for_email", { p_email: email.trim() });
    return !error && data === true;
  } catch {
    return false;
  }
}

/**
 * Did the signed-in person's company ask for its own sign-in while this
 * session came another way (password, Google, Microsoft, Kal Voe)? Any error
 * answers no, so the session stands.
 */
export async function sessionNeedsCompanySignIn(supabase: RpcClient): Promise<boolean> {
  try {
    const { data, error } = await supabase.schema("public").rpc("my_sign_in_needs_sso");
    return !error && data === true;
  } catch {
    return false;
  }
}

/** The sign-in page's company form, with the domain filled in and why. */
export function companySignInPage(domain: string, message: string, next = "/"): string {
  const query = new URLSearchParams({ view: "company" });
  if (domain) query.set("domain", domain);
  query.set("error", message);
  if (next !== "/") query.set("next", next);
  return `/auth?${query.toString()}`;
}
