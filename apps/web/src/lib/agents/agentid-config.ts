export function agentIdOrigin(env: { AGENTID_ENABLED?: string; NEXT_PUBLIC_APP_URL?: string } = { AGENTID_ENABLED: process.env.AGENTID_ENABLED, NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL }): string | null {
  if (env.AGENTID_ENABLED !== "true" || !env.NEXT_PUBLIC_APP_URL) return null;
  try {
    const url = new URL(env.NEXT_PUBLIC_APP_URL);
    if (url.username || url.password || url.search || url.hash || url.pathname !== "/") return null;
    if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) return null;
    return url.origin;
  } catch { return null; }
}

export function isSupabaseAuthorizeUrl(value: string, supabaseUrl: string): boolean {
  try {
    const url = new URL(value);
    const expected = new URL(supabaseUrl);
    return !url.username && !url.password && url.origin === expected.origin && url.pathname === "/auth/v1/authorize";
  } catch { return false; }
}
