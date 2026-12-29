// Settings > General > Account > "Your data" on the phone (KAL-907): the web
// row's export. The request, the ZIP layout, the ZIP parts (50 MB here) and the row's
// words come from @walkthrough/shared (Survey's export-account function, the
// whole Kal Voe account). Each ZIP is built on the phone as base64 and saved
// with what the app already has, as planDownload.ts and shareDocumentList.ts
// do: on iPhone it is written to the cache and the share sheet offers Save to
// Files; React Native's Android share sheet takes text only, so on Android the
// person picks a folder (the Storage Access Framework) and each ZIP is
// written there.
import { Platform, Share } from "react-native";
import * as files from "expo-file-system/legacy";
import { downloadMyData, type ExportProgress, type ExportZipConstructor } from "@walkthrough/shared";
import { mobileSupabaseUrl, supabase } from "@/lib/supabase";

/** The phone's ZIP part size: 50 MB (the web keeps Survey's 250 MB). */
export const PHONE_EXPORT_PART_BYTES = 50 * 1024 * 1024;

/** jszip loads when an export starts, not with Settings. */
const loadJSZip = () => import("jszip").then((m) => m.default satisfies ExportZipConstructor);

export type ZipSaver = (base64: string, fileName: string) => Promise<void>;

/** The person closed the share sheet or the folder picker: stop quietly. */
export class ExportCancelled extends Error {
  constructor() {
    super("Download my data was cancelled.");
    this.name = "ExportCancelled";
  }
}

/** iPhone: write the ZIP to the cache and open the share sheet (Save to Files). */
function shareSheetSaver(cacheDirectory: string): ZipSaver {
  return async (base64, fileName) => {
    const url = `${cacheDirectory}${Date.now()}-${fileName}`;
    try {
      await files.writeAsStringAsync(url, base64, { encoding: files.EncodingType.Base64 });
      const result = await Share.share({ url, title: fileName });
      if (result.action === Share.dismissedAction) throw new ExportCancelled();
    } finally {
      await files.deleteAsync(url, { idempotent: true }).catch(() => {});
    }
  };
}

/** Android: write each ZIP into the folder the person picked. */
function folderSaver(directoryUri: string): ZipSaver {
  const saf = files.StorageAccessFramework;
  return async (base64, fileName) => {
    // createFileAsync takes the name without its extension; the type adds .zip.
    const uri = await saf.createFileAsync(directoryUri, fileName.replace(/\.zip$/i, ""), "application/zip");
    await saf.writeAsStringAsync(uri, base64, { encoding: files.EncodingType.Base64 });
  };
}

/**
 * Where the ZIPs go, asked before anything is gathered so nobody waits for an
 * export and then backs out. null when the person closes the folder picker.
 */
export async function prepareZipSaver(): Promise<ZipSaver | null> {
  if (Platform.OS === "android") {
    // Starts in Documents: Android refuses the phone's top folder and Download.
    const saf = files.StorageAccessFramework;
    const picked = await saf.requestDirectoryPermissionsAsync(saf.getUriForDirectoryInRoot("Documents"));
    return picked.granted ? folderSaver(picked.directoryUri) : null;
  }
  if (!files.cacheDirectory) throw new Error("Your data couldn’t be saved on this device.");
  return shareSheetSaver(files.cacheDirectory);
}

export type MobileExportResult = { parts: number; fileCount: number; failures: string[] };

/** The row's entry point. null when the person cancelled. */
export async function runDownloadMyData(
  onProgress: (progress: ExportProgress) => void,
  deps: { prepareSaver?: typeof prepareZipSaver; now?: Date } = {},
): Promise<MobileExportResult | null> {
  const save = await (deps.prepareSaver ?? prepareZipSaver)();
  if (!save) return null;
  try {
    return await downloadMyData({
      functionsClient: { invoke: (name, options) => supabase.functions.invoke(name, options) },
      storageBase: mobileSupabaseUrl,
      loadZip: loadJSZip,
      output: "base64",
      // A part is held in memory and then as base64 (a third larger) before it
      // is written, so the phone keeps parts to 50 MB, well inside its limit.
      partBytes: PHONE_EXPORT_PART_BYTES,
      onProgress,
      save,
      now: deps.now,
    });
  } catch (err) {
    if (err instanceof ExportCancelled) return null;
    throw err;
  }
}
