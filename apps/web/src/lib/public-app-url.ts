const PUBLIC_ORIGIN = "https://walkthru.kalvoe.com";
const OLD_HOSTS = new Set(["walkthru.tools", "www.walkthru.tools"]);

/** The live setting may still hold the old walkthru.tools address. It forwards,
 *  but a link we hand out shows the address people know. */
export function currentWalkthruUrl(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, "");
  try {
    if (OLD_HOSTS.has(new URL(trimmed).hostname)) return PUBLIC_ORIGIN;
  } catch {
    // Not a full address: hand it back as it is.
  }
  return trimmed;
}

/** Where links in share boxes and emails point, with no slash at the end.
 *  Empty when the setting is missing. */
export function publicAppUrl(): string {
  return currentWalkthruUrl(process.env.NEXT_PUBLIC_APP_URL ?? "");
}
