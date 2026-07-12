import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/utils/supabase/middleware";

export async function proxy(request: NextRequest) {
  // Read-only public pages do not consume an authenticated Supabase client.
  // Public shares authorize through their token-bound RPC instead.
  if (shouldBypassSessionRefresh(request.nextUrl.pathname, request.method)) {
    return NextResponse.next();
  }
  return updateSession(request);
}

export function shouldBypassSessionRefresh(pathname: string, method = "GET") {
  const isReadRequest = method === "GET" || method === "HEAD";
  const isPublicPage =
    pathname === "/auth" || pathname.startsWith("/invites/");

  return (
    pathname.startsWith("/shared/") ||
    (isReadRequest && isPublicPage) ||
    /\/[^/]+\.[^/]+$/.test(pathname)
  );
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.[^/]+$).*)",
  ],
};
