import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/utils/supabase/middleware";
import {
  clientIpFromHeaders,
  limit,
  rateLimitHeaders,
} from "@/lib/rate-limit";

export async function proxy(request: NextRequest) {
  // Coarse per-IP global cap as the outer abuse layer. IP is derived from the
  // platform's forwarded headers (never a raw client value — see
  // request-identity.ts). Enforced before the `/shared/` short-circuit so
  // public share pages are covered too. Per-surface caps still apply at each
  // cost-bearing route/action.
  const ip = clientIpFromHeaders(request.headers);
  const global = await limit("global-ip", ip, "ip");
  if (!global.allowed) {
    return new NextResponse(
      "Too many requests. Please slow down and try again shortly.",
      { status: 429, headers: rateLimitHeaders(global) },
    );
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
