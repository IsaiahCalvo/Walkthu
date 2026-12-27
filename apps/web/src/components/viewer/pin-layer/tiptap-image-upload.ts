"use client";

// The picture button, paste and drop in a Node's note, shared by the card and
// the side panel. The picture is one of the Node's photos: it goes up as any
// other photo does (uploadOrKeepMedia), and the note keeps which photo it is.

import type { Dispatch } from "react";
import type { Editor } from "@tiptap/react";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { uploadOrKeepMedia } from "./media-upload-or-keep";
import { notePictureSrc } from "./note-pictures";
import type { PinLayerAction } from "./pin-state";
import { insertAfterSelection } from "./tiptap-insert-after";

/** TipTapEditor passes its own editor in, so its owner needn't hold it. */
export type ImageUploadHandler = (
  editor: Editor,
  files: File[],
  pos?: number,
) => Promise<void>;

export type CreateImageUploadHandlerArgs = {
  walkthroughId: string;
  nodeId: string;
  dispatch: Dispatch<PinLayerAction>;
};

export function createImageUploadHandler({
  walkthroughId,
  nodeId,
  dispatch,
}: CreateImageUploadHandlerArgs): ImageUploadHandler {
  async function add(editor: Editor, file: File, pos?: number) {
    const localId = `editor-${nodeId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    // Shown from the device at once; kept out of the saved note until it is up.
    const blobUrl = URL.createObjectURL(file);
    insertAfterSelection(editor, { type: "image", attrs: { src: blobUrl } }, pos);

    dispatchWalkthroughEvent("walkthrough.media.started", { walkthroughId, nodeId, localId, kind: "photo" });
    dispatch({
      type: "MEDIA_UPLOAD_STARTED",
      pinId: nodeId,
      upload: { localId, fileName: file.name, kind: "photo", status: "uploading", file },
    });
    const photo = await uploadOrKeepMedia({ dispatch, walkthroughId, nodeId, localId, file, kind: "photo" }).catch(
      () => null,
    );

    if (!editor.isDestroyed) {
      editor.commands.command(({ tr }) => {
        tr.doc.descendants((node, at) => {
          if (node.type.name !== "image" || node.attrs.src !== blobUrl) return true;
          // One that didn't go up leaves the note. The Node's photos show it,
          // with the reason and a retry, or as waiting for the connection.
          if (photo) tr.setNodeAttribute(at, "src", notePictureSrc(photo));
          else tr.delete(at, at + node.nodeSize);
          return false;
        });
        // Undo must not bring back the device's own link: it is dead by then.
        tr.setMeta("addToHistory", false);
        return true;
      });
    }
    URL.revokeObjectURL(blobUrl);
  }

  return async function handleImageFiles(editor, files, pos) {
    if (!editor || editor.isDestroyed) return;
    await Promise.all(files.filter((file) => file.type.startsWith("image/")).map((file) => add(editor, file, pos)));
  };
}
