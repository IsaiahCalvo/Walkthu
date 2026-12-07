import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/utils/supabase/middleware";
import { isStorageSignedUrlProxyPath } from "@/lib/storage-signed-url-proxy";
import { legacyDomainRedirect } from "@/lib/legacy-domain-redirect";

export async function proxy(request: NextRequest) {
  const redirect = legacyDomainRedirect(request.method, new URL(request.url));
  if (redirect) return redirect;

  // The short-lived Storage signature is the authorization for this exact
  // object. Avoid refreshing the app session again for every pdf.js range.
  if (
    isStorageSignedUrlProxyPath(request.nextUrl.pathname) &&
    request.nextUrl.searchParams.get("token")
  ) {
    return NextResponse.next();
  }

  // SHARE-01 / SHARE-02 — public share-link routes (`/shared/<token>`) bypass
  // the Supabase auth session refresh entirely. They rely on token-bound
  // SECURITY DEFINER RPCs, so an unauthenticated visitor with a valid token can
  // render the readonly viewer without any session cookies. Auth refresh on
  // this path would be a no-op anyway, but explicit short-circuit keeps the
  // public route's request lifecycle unmistakable.
  if (request.nextUrl.pathname.startsWith("/shared/")) {
    return NextResponse.next();
  }
  return updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
