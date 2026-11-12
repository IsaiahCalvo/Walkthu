import { NextResponse, type NextRequest } from "next/server";

// Stamped from the real URL in proxy so the root layout can see the path.
// Always overwritten here so a client cannot spoof it to skip the nightly gate.
export const PATHNAME_HEADER = "x-pathname";

export function nextWithPathname(request: NextRequest) {
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(PATHNAME_HEADER, request.nextUrl.pathname);
  return NextResponse.next({
    request: { headers: requestHeaders },
  });
}
