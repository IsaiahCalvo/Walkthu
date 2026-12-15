import { NextResponse, type NextRequest } from "next/server";
import { requestOrigin, safeNextPath } from "@/lib/auth-redirect";
import {
  companyDomainFrom,
  companySignInPage,
  companySignInRequiredMessage,
  sessionNeedsCompanySignIn,
} from "@/lib/company-sign-in";
import { createClient } from "@/utils/supabase/server";

const CALLBACK_FAILED_MESSAGE =
  "That sign-in link did not work. It may have expired, so try again.";

// Every sign-in that leaves the app comes back here with a one-time code:
// password reset emails, email confirmation links, and Google, Microsoft or
// Kal Voe account sign-in. Swapping the code for a session sets the auth
// cookies, then the person continues to `next` (same-site paths only).
//
// A sign-in link made on the server (Survey's agent-sign-in-link function,
// which mails the agents' test inbox) carries `token_hash` and `type` instead
// of a code, because no browser started it and so no PKCE verifier exists.
const TOKEN_HASH_TYPES = new Set(["magiclink", "email"] as const);
type TokenHashType = "magiclink" | "email";

function tokenHashType(value: string | null): TokenHashType | null {
  return value && TOKEN_HASH_TYPES.has(value as TokenHashType) ? (value as TokenHashType) : null;
}
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  // nextUrl.origin can name a different host than the browser used (the dev
  // server reports localhost for 127.0.0.1, and proxies rewrite hosts). The
  // session cookies belong to the host the browser asked for, so return there.
  const hasHost =
    request.headers.has("x-forwarded-host") || request.headers.has("host");
  const origin = hasHost
    ? requestOrigin(request.headers)
    : request.nextUrl.origin;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const otpType = tokenHashType(searchParams.get("type"));
  const next = safeNextPath(searchParams.get("next"));

  // A HEAD request (a link checker, a mail preview) must not use up a
  // one-time link before the person opens it.
  if (request.method === "HEAD" && (code || tokenHash)) {
    return new NextResponse(null, { status: 204 });
  }

  if (code || (tokenHash && otpType)) {
    const supabase = await createClient();
    const { data, error } = code
      ? await supabase.auth.exchangeCodeForSession(code)
      : await supabase.auth.verifyOtp({ token_hash: tokenHash!, type: otpType! });
    if (!error) {
      // A company that asks for its own sign-in: a session made another way
      // (Google, Microsoft, Kal Voe, an email link) is signed out here and
      // the sign-in page opens on company sign-in, saying why.
      if (await sessionNeedsCompanySignIn(supabase)) {
        await supabase.auth.signOut({ scope: "local" });
        const domain = companyDomainFrom(data?.user?.email ?? "");
        return NextResponse.redirect(
          new URL(companySignInPage(domain, companySignInRequiredMessage(domain), next), origin),
        );
      }
      return NextResponse.redirect(new URL(next, origin));
    }
  }

  const failed = new URL("/auth", origin);
  failed.searchParams.set("error", CALLBACK_FAILED_MESSAGE);
  // Keep the app destination on retry, without re-entering a failed auth flow.
  if (next !== "/" && !next.startsWith("/auth")) failed.searchParams.set("next", next);
  return NextResponse.redirect(failed);
}
