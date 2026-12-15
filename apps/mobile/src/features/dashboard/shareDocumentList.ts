import { Platform, Share } from "react-native";
import * as files from "expo-file-system/legacy";
import { documentListCsv } from "@walkthrough/shared";
import type { LocalWalkthrough } from "@/storage/localDatabase";

export async function shareDocumentList(rows: LocalWalkthrough[]) {
  if (!rows.length) return;
  const message = documentListCsv(rows);
  // React Native's Android share sheet takes text only. iOS accepts a file URL.
  if (Platform.OS !== "ios" || !files.cacheDirectory) {
    await Share.share({ title: "Walkthru documents.csv", message });
    return;
  }
  const url = files.cacheDirectory + "Walkthru-documents-" + Date.now() + ".csv";
  try {
    await files.writeAsStringAsync(url, message);
    await Share.share({ url });
  } finally {
    await files.deleteAsync(url, { idempotent: true }).catch(() => {});
  }
}
