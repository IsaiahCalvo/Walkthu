import { safeHttpsUrl } from "@/lib/safe-https-url";

// Where a Microsoft file is, in the words a person uses. Its web address
// names their own OneDrive "personal › jo_contoso_onmicrosoft_com › Documents"
// on a SharePoint host, which reads as somewhere else (KAL-1048).

const isSharePointHost = (host: string) => /\.sharepoint\.com$/i.test(host);
const isOwnOneDrive = (url: URL) => /-my\.sharepoint\.com$/i.test(url.hostname);

/** "OneDrive › Walkthru › Plan.pdf", or null when the address doesn't end in the file's name. */
export function drivePlace(webUrl: string | null | undefined, name: string): string | null {
  const safe = safeHttpsUrl(webUrl);
  if (!safe) return null;
  try {
    const url = new URL(safe);
    const path = url.searchParams.get("id") || decodeURIComponent(url.pathname);
    if (!path.endsWith("/" + name)) return null;
    const parts = path.split("/").filter(Boolean);
    if (isOwnOneDrive(url) && parts[0] === "personal") {
      return ["OneDrive", ...parts.slice(parts[2] === "Documents" ? 3 : 2)].join(" › ");
    }
    // The first part only says that a site or a team follows.
    if (isSharePointHost(url.hostname) && /^(sites|teams)$/i.test(parts[0] ?? "")) return parts.slice(1).join(" › ");
    return parts.join(" › ");
  } catch {
    // Older links can lack a usable path.
    return null;
  }
}

/** The words of a link to a saved file. */
export function openInWords(webUrl: string): string {
  try {
    const url = new URL(webUrl);
    return isSharePointHost(url.hostname) && !isOwnOneDrive(url) ? "Open in SharePoint" : "Open in OneDrive";
  } catch {
    return "Open in OneDrive";
  }
}
