import type { RefObject } from "react";
import { homeList, sayUploading, startDocument, waitingWords } from "@/lib/start-document";
import { PLAN_LIMIT_MS } from "@/components/upload/home/project-data";
import { isPlanLimit, planLimitWords, PLANS_HREF, purchaseUiHidden } from "@/lib/purchase-ui";
import { useRouter } from "next/navigation";
import { dispatchQueuedWalkthroughOpen } from "@/lib/walkthrough-open-queue";
import { countLabel } from "@/vendor/survey-home/countLabel.js";
import useFileDropZone from "@/vendor/survey-viewer/src/hooks/useFileDropZone.js";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast.js";

/**
 * Files from the computer dropped on an open walk open as walks of their own,
 * one after another, each in a new tab (Survey's drop on an open document).
 */
export function useWalkFileDrop({
  userId,
  enabled,
  areaRef,
}: {
  userId: string;
  enabled: boolean;
  areaRef: RefObject<HTMLElement | null>;
}) {
  const router = useRouter();

  function reportFailure(file: File, reason: string, retry?: () => void) {
    if (isPlanLimit(reason)) {
      showToast(planLimitWords(reason), "error", {
        duration: PLAN_LIMIT_MS,
        action: purchaseUiHidden() ? undefined : { label: "See plans", onClick: () => router.push(PLANS_HREF) },
      });
      return;
    }
    showToast(`“${file.name}”: ${reason}`, "error", {
      action: retry ? { label: "Try again", onClick: retry, id: file.name } : undefined,
    });
  }

  async function openFiles(files: File[]) {
    for (const [index, file] of files.entries()) {
      const left = files.length - index;
      sayUploading(left > 1 ? `Uploading ${countLabel(left, "file")}…` : `Uploading “${file.name}”…`);
      const started = await startDocument(file, { userId, onNote: (text) => showToast(text) });
      if (!started.ok) {
        reportFailure(file, started.reason, started.retry ? () => void openFiles([file]) : undefined);
        // The plan has no room for the rest either: say it once.
        if (isPlanLimit(started.reason)) return;
        continue;
      }
      homeList.stale = true;
      if (started.waiting) showToast(waitingWords(started.name), "info");
      dispatchQueuedWalkthroughOpen({ walkthroughId: started.walkthroughId, name: started.name });
    }
  }

  const { dropProps, overlay } = useFileDropZone({
    enabled,
    resolveTarget: () => ({ key: "viewer", kind: "viewer", el: areaRef.current }),
    onDropFiles: (files) => void openFiles(files),
  });
  return {
    dropProps,
    overlay: overlay && { ...overlay, label: "Drop files to open" },
  };
}
