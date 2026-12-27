import { safeHttpsUrl } from "@/lib/safe-https-url";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast";

/** Says where a file went, in Survey's words, with a button that opens it. */
export function showSavedToast(name: string, drive: "OneDrive" | "Google Drive", folder: string | null, webUrl: string | null): void {
  const url = safeHttpsUrl(webUrl);
  showToast(
    `Saved ${name} to ${drive}${folder ? `, in the ${folder} folder` : ""}.`,
    "success",
    url ? { action: { label: `Open in ${drive}`, onClick: () => window.open(url, "_blank", "noopener,noreferrer") } } : {},
  );
}
