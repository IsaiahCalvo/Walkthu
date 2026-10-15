"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { getPublicSupabaseEnv } from "@/lib/env";
import { agentIdOrigin, isSupabaseAuthorizeUrl } from "@/lib/agents/agentid-config";

export async function signInWithAgentId() {
  const origin = agentIdOrigin();
  if (!origin) redirect("/auth?error=AgentID%20is%20not%20configured");
  let authorizeUrl: string | null = null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "custom:agentid",
      options: { scopes: "openid email profile", redirectTo: `${origin}/auth/callback`, skipBrowserRedirect: true },
    });
    if (!error && data.url && isSupabaseAuthorizeUrl(data.url, getPublicSupabaseEnv().url)) authorizeUrl = data.url;
  } catch { /* Do not expose provider errors or OAuth data in UI/logs. */ }
  if (!authorizeUrl) redirect("/auth?error=AgentID%20sign-in%20is%20unavailable");
  redirect(authorizeUrl);
}
