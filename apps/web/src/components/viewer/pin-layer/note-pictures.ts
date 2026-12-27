import { createContext } from "react";
import type { JSONContent } from "@tiptap/core";
import type { MediaRecord } from "@/lib/walkthroughs";

/**
 * A picture in a note is one of the Node's own photos. The note keeps which
 * photo it is, never a link to the file: a file link stops working after 15
 * minutes, and the server refuses a note that holds one.
 */
const PREFIX = "/api/media/";

/** Every Node's photos in the open walk, by Node id. */
export const NotePhotosContext = createContext<Readonly<Record<string, MediaRecord[]>>>({});

type PhotoId = Pick<MediaRecord, "id" | "captured_at_ms">;

export function notePictureSrc(photo: PhotoId): string {
  return `${PREFIX}${photo.id}?at=${photo.captured_at_ms}`;
}

export function isNotePictureSrc(src: string | null | undefined): boolean {
  return Boolean(src?.startsWith(PREFIX));
}

/**
 * The photo a note's picture stands for. A copied walk gives its photos new
 * ids and keeps the moment they were taken, so that finds them there.
 */
export function findNotePicture(
  src: string,
  photosByNode: Readonly<Record<string, MediaRecord[]>>,
): MediaRecord | null {
  if (!isNotePictureSrc(src)) return null;
  const [id, query = ""] = src.slice(PREFIX.length).split("?");
  const at = Number(new URLSearchParams(query).get("at"));
  let sameMoment: MediaRecord | null = null;
  for (const photos of Object.values(photosByNode)) {
    for (const photo of photos) {
      if (photo.id === id) return photo;
      if (at && photo.captured_at_ms === at) sameMoment ??= photo;
    }
  }
  return sameMoment;
}

/** The note as it may be saved: a picture still going up is not in it yet. */
export function savableNote(doc: JSONContent): JSONContent {
  if (!doc.content) return doc;
  const content = doc.content
    .filter((node) => node.type !== "image" || isNotePictureSrc(node.attrs?.src as string | undefined))
    .map(savableNote);
  return content.length === doc.content.length && content.every((node, i) => node === doc.content?.[i])
    ? doc
    : { ...doc, content };
}
