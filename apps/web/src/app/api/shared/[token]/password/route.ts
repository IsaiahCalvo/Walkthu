import { LINK_PASSWORD_MAX } from "@/lib/link-password";
import { isSameOriginRequest } from "@/lib/same-origin-request";
import { openShareLink, sharePassCookie } from "@/lib/share-link-password-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
type Context = { params: Promise<{ token: string }> };

/** Whether this viewer still has to type the link's password. */
export async function GET(request: Request, ctx: Context): Promise<Response> {
  const { token } = await ctx.params;
  const { status } = await openShareLink(token, { cookieHeader: request.headers.get("cookie") });
  if (status === "unknown") return Response.json({ error: "Try again." }, { status: 503, headers: NO_STORE });
  return Response.json({ status }, { headers: NO_STORE });
}

/** The typed password. The right one is kept in a cookie only the server reads. */
export async function POST(request: Request, ctx: Context): Promise<Response> {
  if (!isSameOriginRequest(request)) return Response.json({ error: "Not allowed." }, { status: 403, headers: NO_STORE });
  const { token } = await ctx.params;
  const body = (await request.json().catch(() => null)) as { password?: unknown } | null;
  const password = typeof body?.password === "string" ? body.password : "";
  if (!password || password.length > LINK_PASSWORD_MAX) return Response.json({ status: "wrong" }, { headers: NO_STORE });
  const visitor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  const { status, pass } = await openShareLink(token, { password, visitor });
  if (status === "unknown") return Response.json({ error: "Try again." }, { status: 503, headers: NO_STORE });
  const response = Response.json({ status }, { headers: NO_STORE });
  if (status === "ok" && pass) {
    const proto = request.headers.get("x-forwarded-proto")?.split(",")[0] ?? new URL(request.url).protocol;
    response.headers.append("Set-Cookie", sharePassCookie(token, pass, proto.startsWith("https")));
  }
  return response;
}
