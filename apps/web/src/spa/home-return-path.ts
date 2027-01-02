import { importSource } from "@/components/upload/home/import-source";
import { SUITE_UUID } from "@/lib/suite/suite-transfer";

/** "connected" is Connected services in links already out there. */
const SETTINGS_TABS = ["security", "annotations", "connected", "connected-services", "sync", "nodes", "capture", "subscription", "privacy"];

// Rebuild phone destinations from known fields. Sign-in should return to
// the requested screen without forwarding stray query values.
export function homeReturnPath(search: string, projectId?: string) {
  if (projectId) return `/survey-projects/${projectId}`;
  const params = new URLSearchParams(search);
  if (params.has("project")) return `/${search}`;
  const section = params.get("section");
  if (section === "settings") {
    const tab = params.get("tab");
    return tab && SETTINGS_TABS.includes(tab)
      ? `/?section=settings&tab=${tab}` : null;
  }
  if (section === "templates") {
    const id = params.get("template");
    return id && SUITE_UUID.test(id) ? `/?section=templates&template=${id}` : "/?section=templates";
  }
  if (section) return null;
  const source = importSource(params.get("importSource"));
  if (source) return `/?importSource=${source}`;
  const document = params.get("documentActions");
  return document && SUITE_UUID.test(document) ? `/?documentActions=${document}` : null;
}
