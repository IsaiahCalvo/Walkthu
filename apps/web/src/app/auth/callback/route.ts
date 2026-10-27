import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { agentIdOrigin } from "@/lib/agents/agentid-config";

export async function GET(request: Request) {
  const origin = agentIdOrigin();
  if (!origin) return new Response("AgentID is not configured", { status: 503, headers: { "Cache-Control": "no-store" } });
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (code && code.length <= 2048 && !url.searchParams.has("error")) {
    try {
      const supabase = await createClient();
      // The SSR client checks the PKCE verifier cookie; codes alone cannot create a session.
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) return NextResponse.redirect(`${origin}/`, { headers: { "Cache-Control": "no-store" } });
    } catch { /* Return a generic failure without reflecting provider data. */ }
  }
  return NextResponse.redirect(`${origin}/auth?error=AgentID%20sign-in%20failed`, { headers: { "Cache-Control": "no-store" } });
}
