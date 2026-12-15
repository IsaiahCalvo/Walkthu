import { CryptoDigestAlgorithm, digestStringAsync } from "expo-crypto";
import * as files from "expo-file-system/legacy";
import type { PlanSheet } from "@/lib/planLayout";
import type { DocumentScope } from "./pdfDocument";

const directory = files.cacheDirectory && files.cacheDirectory + "edited-plans/";
const maxPages = 20;
const digest = (parts: unknown[]) => digestStringAsync(CryptoDigestAlgorithm.SHA256, JSON.stringify(parts));

// The source raster is unrotated. A duplicate may have the same source
// page but has its own edits, so include both page identities.
export function pageKey(scope: DocumentScope, page: PlanSheet) {
  return digest([scope.userId, scope.walkthroughId, scope.floorId, scope.assetId, page.pageIndex,
    page.sourcePageIndex ?? page.pageIndex]);
}

export function versionKey(rows: { source_asset_id: string; source_annotation_id: string; revision: number }[]) {
  return digest(rows.map(row => [row.source_asset_id, row.source_annotation_id, row.revision]).sort());
}

const isRaster = (name: string) => /^[a-f0-9]{64}-[a-f0-9]{64}\.jpg$/.test(name);
async function contents() {
  if (!directory) return [];
  return (await files.readDirectoryAsync(directory).catch(() => [] as string[])).filter(isRaster);
}

export async function cachedEditedPage(key: string) {
  const name = (await contents()).find(value => value.startsWith(key + "-"));
  return name ? { uri: directory + name, version: name.slice(key.length + 1, -4) } : null;
}

export async function clearEditedPage(key: string) {
  if (!directory) return;
  const names = (await contents()).filter(name => name.startsWith(key + "-"));
  await Promise.all(names.map(name => files.deleteAsync(directory + name, { idempotent: true })));
}

const prefix = "data:image/jpeg;base64,";
export function validJpeg(data: unknown): data is string {
  return typeof data === "string" && data.startsWith(prefix + "/9j/") && data.length <= 16 * 1024 * 1024;
}

export async function cacheEditedPage(key: string, version: string, data: string, current: () => boolean) {
  if (!directory || !validJpeg(data) || !current()) return;
  const name = key + "-" + version + ".jpg";
  if (!isRaster(name)) return;
  await files.makeDirectoryAsync(directory, { intermediates: true });
  const target = directory + name;
  const temporary = target + ".part";
  try {
    await files.writeAsStringAsync(temporary, data.slice(prefix.length), { encoding: files.EncodingType.Base64 });
    if (!current()) return;
    await files.moveAsync({ from: temporary, to: target });
  } finally {
    await files.deleteAsync(temporary, { idempotent: true });
  }
  if (!current()) return;
  const prior = (await contents()).filter(other => other !== name);
  const pages = await Promise.all(prior.map(async other => {
    const stat = await files.getInfoAsync(directory + other);
    return { other, time: stat.exists ? stat.modificationTime : 0 };
  }));
  const ordered = pages.sort((a, b) => b.time - a.time);
  let retained = 1;
  for (const { other } of ordered) {
    if (!current()) return;
    if (other.startsWith(key + "-") || ++retained > maxPages) {
      await files.deleteAsync(directory + other, { idempotent: true });
    }
  }
}
