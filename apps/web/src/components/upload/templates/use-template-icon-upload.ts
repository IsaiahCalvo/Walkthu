"use client";

import {
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import { useRouter } from "next/navigation";
import {
  createSignedUploadUrlForNodeTypeIconAction,
  updateTemplateNodeTypeAction,
} from "@/app/actions/template-actions";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { NodeTypeRecord } from "@/lib/walkthroughs";
import {
  decodedHeicIconFileName,
  detectTemplateIconUpload,
  normalizeTemplateIconFile,
} from "./template-icon-upload";
import { clearIconUpdate } from "./template-appearance-model";
import { orUnreachable } from "@/lib/server-reach";

type TemplateAppearancePatches = Record<string, Partial<NodeTypeRecord>>;

type UseTemplateIconUploadOptions = {
  selectedType: NodeTypeRecord | null;
  /** The open template's Categories, so a cleared icon-only Node takes an unused ring. */
  siblingTypes?: ReadonlyArray<{ color: string | null }>;
  fileInputRef: RefObject<HTMLInputElement | null>;
  setError: Dispatch<SetStateAction<string | null>>;
  setAppearancePatches: Dispatch<SetStateAction<TemplateAppearancePatches>>;
  setIconOffsetX: Dispatch<SetStateAction<number>>;
  setIconOffsetY: Dispatch<SetStateAction<number>>;
  setIconScale: Dispatch<SetStateAction<number>>;
  startTransition: (scope: () => void) => void;
};

function dispatchIconUpdate(
  detail: Pick<NodeTypeRecord, "id"> & Partial<NodeTypeRecord>,
) {
  dispatchWalkthroughEvent("walkthrough.nodeType.updated", detail);
}

export function useTemplateIconUpload({
  selectedType,
  siblingTypes = [],
  fileInputRef,
  setError,
  setAppearancePatches,
  setIconOffsetX,
  setIconOffsetY,
  setIconScale,
  startTransition,
}: UseTemplateIconUploadOptions) {
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const router = useRouter();

  function applyPreview(id: string, previewUrl: string) {
    setAppearancePatches((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] ?? {}),
        iconSignedUrl: previewUrl,
        icon_offset_x: 0,
        icon_offset_y: 0,
        icon_scale: 1,
      },
    }));
    setIconOffsetX(0);
    setIconOffsetY(0);
    setIconScale(1);
    dispatchIconUpdate({
      id,
      iconSignedUrl: previewUrl,
      icon_offset_x: 0,
      icon_offset_y: 0,
      icon_scale: 1,
    });
  }

  function clearIcon() {
    if (!selectedType) return;
    if (selectedType.id.startsWith("temp-")) return;
    startTransition(async () => {
      setError(null);
      // Back to an inset pin, so its ring and fill can be picked and saved again.
      const cleared = clearIconUpdate(selectedType, siblingTypes);
      const result = await orUnreachable(updateTemplateNodeTypeAction({
        nodeTypeId: selectedType.id,
        ...cleared.actionPayload,
      }));
      if (!result.ok) {
        setError(result.reason);
        return;
      }
      console.log("[templates] icon:cleared", { id: selectedType.id });
      dispatchIconUpdate({
        id: selectedType.id,
        ...cleared.patch,
        iconSignedUrl: null,
      });
      router.refresh();
    });
  }

  async function uploadIcon(file: File) {
    if (!selectedType) return;
    if (selectedType.id.startsWith("temp-")) return;
    const id = selectedType.id;
    const { extension, detectedType, isHeicFile } =
      detectTemplateIconUpload(file);
    console.log("[templates] icon:upload-start", {
      id,
      name: file.name,
      browserType: file.type,
      detectedType,
      ext: extension,
      size: file.size,
    });

    if (!isHeicFile) {
      const previewUrl = URL.createObjectURL(file);
      applyPreview(id, previewUrl);
      console.log("[templates] icon:preview-shown", { id, kind: detectedType });
    }

    setUploadingIcon(true);
    setError(null);
    try {
      let uploadFile = normalizeTemplateIconFile(file, detectedType);
      if (isHeicFile) {
        try {
          const heicMod = await import("heic-decode");
          const decoded = await heicMod.default({
            buffer: new Uint8Array(await file.arrayBuffer()),
          });
          const canvas = document.createElement("canvas");
          canvas.width = decoded.width;
          canvas.height = decoded.height;
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("Canvas 2D context unavailable.");
          const imgData = ctx.createImageData(decoded.width, decoded.height);
          imgData.data.set(decoded.data);
          ctx.putImageData(imgData, 0, 0);
          const pngBlob = await new Promise<Blob>((resolve, reject) =>
            canvas.toBlob(
              (b) => (b ? resolve(b) : reject(new Error("toBlob failed"))),
              "image/png",
            ),
          );
          uploadFile = new File(
            [pngBlob],
            decodedHeicIconFileName(file.name),
            { type: "image/png" },
          );
          console.log("[templates] icon:heic-decoded", {
            id,
            originalBytes: file.size,
            pngBytes: pngBlob.size,
          });
          applyPreview(id, URL.createObjectURL(uploadFile));
        } catch (heicErr) {
          setError(
            heicErr instanceof Error
              ? `Couldn't decode HEIC: ${heicErr.message}`
              : "Couldn't decode HEIC.",
          );
          return;
        }
      }

      const signed = await createSignedUploadUrlForNodeTypeIconAction({
        nodeTypeId: selectedType.id,
        fileName: uploadFile.name,
        fileSize: uploadFile.size,
        fileType: uploadFile.type,
      });
      if (!signed.ok) {
        console.log("[templates] icon:signed-url-rejected", {
          id: selectedType.id,
          sentType: uploadFile.type,
          reason: signed.reason,
        });
        setError(signed.reason);
        return;
      }
      console.log("[templates] icon:signed-url-ok", {
        id: selectedType.id,
        sentType: uploadFile.type,
        storagePath: signed.storagePath,
      });

      const upload = await fetch(signed.uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": uploadFile.type || "application/octet-stream",
        },
        body: uploadFile,
      });
      if (!upload.ok) {
        setError(`Upload failed: ${upload.status}`);
        return;
      }

      const saved = await updateTemplateNodeTypeAction({
        nodeTypeId: selectedType.id,
        iconStoragePath: signed.storagePath,
        iconOffsetX: 0,
        iconOffsetY: 0,
        iconScale: 1,
      });
      if (!saved.ok) {
        setError(saved.reason);
        return;
      }

      setAppearancePatches((prev) => ({
        ...prev,
        [id]: {
          ...(prev[id] ?? {}),
          icon_storage_path: signed.storagePath,
        },
      }));
      console.log("[templates] icon:uploaded", {
        id,
        storagePath: signed.storagePath,
        recentered: true,
      });
      router.refresh();
    } finally {
      setUploadingIcon(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return {
    clearIcon,
    uploadIcon,
    uploadingIcon,
  };
}
