// Saves a file the web screens made (an export, a print, a node list, a
// recording). The page sends it in pieces (packages/shared phone-web-shell.ts);
// they are written to the phone's cache as they come, then on iPhone the share
// sheet opens (Save to Files, Print, Mail). React Native's Android share sheet
// takes text only, so on Android the person picks a folder, as
// features/home/accountExport.ts does. The picker starts in Documents: Android
// refuses the phone's top folder and Download.
import { Platform, Share } from "react-native";
import * as files from "expo-file-system/legacy";
import type { ShellFileChunk } from "@walkthrough/shared";

export function safeShellFileName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = name.replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
  const extension = /\.[a-z0-9]{1,8}$/i.exec(clean)?.[0] ?? "";
  const base = clean.slice(0, clean.length - extension.length).replace(/^[. ]+/, "").slice(0, 120).trim();
  return `${base || "Walkthru file"}${extension}`;
}

export type ShellFileStore = {
  /** Makes an empty place for the file and returns its address. */
  create(name: string): Promise<string>;
  append(uri: string, base64: string): Promise<void>;
  /** Hands the whole file to the person. */
  present(uri: string, name: string, mime: string): Promise<void>;
  remove(uri: string): Promise<void>;
};

export const phoneFileStore: ShellFileStore = {
  async create(name) {
    if (!files.cacheDirectory) throw new Error("No room to save on this device.");
    // Its own folder, so the share sheet shows the file's real name.
    const folder = `${files.cacheDirectory}shell-file-${Date.now()}/`;
    await files.makeDirectoryAsync(folder, { intermediates: true });
    const uri = folder + encodeURIComponent(name);
    await files.writeAsStringAsync(uri, "");
    return uri;
  },
  append: (uri, base64) =>
    files.writeAsStringAsync(uri, base64, { encoding: files.EncodingType.Base64, append: true }),
  async present(uri, name, mime) {
    if (Platform.OS === "ios") {
      await Share.share({ url: uri, title: name });
      return;
    }
    const saf = files.StorageAccessFramework;
    const picked = await saf.requestDirectoryPermissionsAsync(saf.getUriForDirectoryInRoot("Documents"));
    if (!picked.granted) return;
    const target = await saf.createFileAsync(picked.directoryUri, name.replace(/\.[a-z0-9]{1,8}$/i, ""), mime);
    const data = await files.readAsStringAsync(uri, { encoding: files.EncodingType.Base64 });
    await saf.writeAsStringAsync(target, data, { encoding: files.EncodingType.Base64 });
  },
  remove: (uri) => files.deleteAsync(uri.slice(0, uri.lastIndexOf("/") + 1), { idempotent: true }),
};

/**
 * Takes the page's pieces in order, whatever file they belong to, and answers
 * once per file. A piece out of order means the page reloaded in the middle:
 * that file is dropped.
 */
export function createShellFileSaver(
  answer: (id: string, ok: boolean) => void,
  store: ShellFileStore = phoneFileStore,
) {
  const open = new Map<string, { uri: string; next: number }>();
  let queue: Promise<void> = Promise.resolve();

  async function take(chunk: ShellFileChunk): Promise<void> {
    const name = safeShellFileName(chunk.name);
    let file = open.get(chunk.id);
    if (!file) {
      // Later pieces of a file that already failed.
      if (chunk.index !== 0) return;
      file = { uri: await store.create(name), next: 0 };
      open.set(chunk.id, file);
    }
    try {
      if (chunk.index !== file.next) throw new Error("A piece of the file is missing.");
      if (chunk.data) await store.append(file.uri, chunk.data);
      file.next += 1;
      if (!chunk.last) return;
      await store.present(file.uri, name, chunk.mime);
    } catch (error) {
      open.delete(chunk.id);
      await store.remove(file.uri).catch(() => undefined);
      throw error;
    }
    open.delete(chunk.id);
    await store.remove(file.uri).catch(() => undefined);
    answer(chunk.id, true);
  }

  return {
    take(chunk: ShellFileChunk): Promise<void> {
      queue = queue.then(() => take(chunk)).catch(() => answer(chunk.id, false));
      return queue;
    },
  };
}
