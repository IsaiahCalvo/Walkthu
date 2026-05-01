import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/utils/supabase/middleware";

export async function proxy(request: NextRequest) {
  // SHARE-01 / SHARE-02 — public share-link routes (`/shared/<token>`) bypass
  // the Supabase auth session refresh entirely. They rely on the
  // SECURITY DEFINER `resolve_share_link` RPC granted to anon, so an
  // unauthenticated visitor with a valid token can render the readonly
  // viewer without any session cookies. Auth refresh on this path would be
  // a no-op anyway, but explicit short-circuit keeps the public route's
  // request lifecycle unmistakable.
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
