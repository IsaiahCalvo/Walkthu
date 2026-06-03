import "server-only";

const DEV_ROUTE_HEADER = "x-walkthrough-dev-route";
const DEV_ROUTE_HEADER_VALUE = "1";

function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export function devRouteGuard(request: Request): Response | null {
  if (process.env.NODE_ENV === "production") {
    return new Response("disabled in production", { status: 403 });
  }

  if (!isSameOrigin(request)) {
    return new Response("forbidden", { status: 403 });
  }

  if (request.headers.get(DEV_ROUTE_HEADER) !== DEV_ROUTE_HEADER_VALUE) {
    return new Response("forbidden", { status: 403 });
  }

  return null;
}
