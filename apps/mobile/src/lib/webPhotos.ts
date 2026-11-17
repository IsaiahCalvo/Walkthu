// Photos added on the web for a walkthrough. The phone keeps a copy of each
// under web-media/<walkthroughId>/ so they still show with no signal.
import * as FileSystem from "expo-file-system/legacy";
import { supabase } from "@/lib/supabase";

const BUCKET = "walkthrough-assets";

function walkthroughFolder(walkthroughId: string) {
  return `${FileSystem.documentDirectory ?? ""}web-media/${walkthroughId}/`;
}

/** The file name a web photo is kept under: its id plus the stored extension. */
export function webPhotoFileName(id: string, storagePath: string) {
  const match = /\.([a-z0-9]{1,5})$/i.exec(storagePath);
  return `${id}.${match ? match[1].toLowerCase() : "jpg"}`;
}

/**
 * Saves each photo on the phone and returns where it landed, by id. A photo
 * that fails to come down is left out and tried again on the next refresh.
 * Ids in onPhone (taken here, or already listed) are never downloaded.
 * Copies of photos no longer listed are removed.
 */
export async function saveWebPhotos(
  walkthroughId: string,
  photos: readonly { id: string; storage_path: string }[],
  onPhone: ReadonlySet<string>,
): Promise<Map<string, string>> {
  const folder = walkthroughFolder(walkthroughId);
  await FileSystem.makeDirectoryAsync(folder, { intermediates: true });
  const saved = new Map<string, string>();
  for (const photo of photos) {
    const target = folder + webPhotoFileName(photo.id, photo.storage_path);
    try {
      if (!(await FileSystem.getInfoAsync(target)).exists) {
        if (onPhone.has(photo.id)) continue;
        const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(photo.storage_path, 600);
        if (error || !data?.signedUrl) continue;
        const result = await FileSystem.downloadAsync(data.signedUrl, target);
        if (result.status !== 200) {
          await FileSystem.deleteAsync(target, { idempotent: true });
          continue;
        }
      }
      saved.set(photo.id, target);
    } catch {
      await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => undefined);
    }
  }
  const keep = new Set(photos.map((photo) => webPhotoFileName(photo.id, photo.storage_path)));
  for (const name of await FileSystem.readDirectoryAsync(folder)) {
    if (!keep.has(name)) await FileSystem.deleteAsync(folder + name, { idempotent: true });
  }
  return saved;
}
