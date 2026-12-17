// "Download my data" (Settings > General > Account, KAL-907) on the web. The
// request, the ZIP layout and the row's words live in @walkthrough/shared so
// the phone app builds the same export; the web hands in jszip, loaded when an
// export starts rather than with Settings, and saves each part as bytes.

import {
  buildAccountExportZips as buildSharedZips,
  downloadMyData as downloadSharedData,
  type BuildAccountExportOptions,
  type ExportManifest,
  type ExportZipConstructor,
} from "@walkthrough/shared";

export {
  ACCOUNT_EXPORT_ERROR_TEXT,
  ACCOUNT_EXPORT_FUNCTION,
  ACCOUNT_EXPORT_NETWORK_ERROR_TEXT,
  EXPORT_PART_BYTES,
  accountExportDoneText,
  accountExportFileName,
  planExportPaths,
  rebaseStorageLink,
  requestAccountExport,
} from "@walkthrough/shared";
export type {
  ExportFetch,
  ExportFile,
  ExportFunctionsClient,
  ExportManifest,
  ExportProgress,
  SaveZip,
} from "@walkthrough/shared";

const loadJSZip = () => import("jszip").then((m) => m.default satisfies ExportZipConstructor);

/** The shared builder with jszip, handing each part over as bytes. */
export function buildAccountExportZips(
  manifest: ExportManifest,
  options: Omit<BuildAccountExportOptions<"uint8array">, "loadZip" | "output">,
) {
  return buildSharedZips(manifest, { ...options, loadZip: loadJSZip, output: "uint8array" });
}

/** Settings entry point. */
export function downloadMyData(options: Omit<Parameters<typeof downloadSharedData<"uint8array">>[0], "loadZip" | "output">) {
  return downloadSharedData({ ...options, loadZip: loadJSZip, output: "uint8array" });
}
