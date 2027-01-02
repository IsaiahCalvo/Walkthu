import { saveBlob } from "@/components/viewer/export-download";
import { downloadMyData, type ExportProgress } from "@/lib/account-export";
import { getPublicSupabaseEnv } from "@/lib/env";
import { createClient } from "@/utils/supabase/client";

/**
 * Survey's "Download my data" (KAL-907): Survey's export-account function,
 * which covers the whole Kal Voe account, zipped on this device and saved.
 */
export async function runDownloadMyData(onProgress: (progress: ExportProgress) => void) {
  const db = createClient();
  const { url } = getPublicSupabaseEnv("Download my data");
  return downloadMyData({
    functionsClient: { invoke: (name, options) => db.functions.invoke(name, options) },
    storageBase: url,
    onProgress,
    save: (bytes, fileName) => saveBlob(new Blob([bytes as BlobPart], { type: "application/zip" }), fileName),
  });
}
