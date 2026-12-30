import { useMemo, useRef, type DragEvent, type RefObject } from "react";
import { dropPicturesOnPage, pageForPicture } from "@/lib/inserted-image";
import { besideSidePanels, viewerBounds } from "@/lib/keep-on-screen";
import { homeList, sayUploading, startDocument, waitingWords } from "@/lib/start-document";
import { PLAN_LIMIT_MS } from "@/components/upload/home/project-data";
import { isPlanLimit, planLimitWords, PLANS_HREF, purchaseUiHidden } from "@/lib/purchase-ui";
import { useRouter } from "next/navigation";
import { dispatchQueuedWalkthroughOpen } from "@/lib/walkthrough-open-queue";
import { countLabel } from "@/vendor/survey-home/countLabel.js";
import useFileDropZone from "@/vendor/survey-viewer/src/hooks/useFileDropZone.js";
import { isPictureDrag } from "@/vendor/survey-viewer/src/utils/fileDrop.js";
import { showToast } from "@/vendor/survey-viewer/src/utils/toast.js";

type DropProps = ReturnType<typeof useFileDropZone>["dropProps"];

/**
 * Over a page React hands one drag event to the shell twice, because the
 * page's marks are drawn by portals inside the box of another portal. The drop
 * zone took the second time for a claim by something on the page, and its card
 * never showed there.
 */
function useHeardOnce({ onDragEnter, onDragOver, onDragLeave, onDrop }: DropProps): DropProps {
  const heard = useRef<Event | null>(null);
  return useMemo(() => {
    const once = (handler: DropProps["onDrop"]) =>
      handler &&
      ((event: DragEvent<HTMLElement>) => {
        if (heard.current === event.nativeEvent) return;
        heard.current = event.nativeEvent;
        handler(event);
      });
    return {
      onDragEnter: once(onDragEnter),
      onDragOver: once(onDragOver),
      onDragLeave: once(onDragLeave),
      onDrop: once(onDrop),
    };
  }, [onDragEnter, onDragOver, onDragLeave, onDrop]);
}

/**
 * The page a dragged picture would land on, and the part of it on screen: a
 * page runs on under the bars and side panels, and the outline must not.
 */
function pictureSpot(event: DragEvent<HTMLElement>) {
  const { clientX, clientY } = event;
  if (!isPictureDrag(event.dataTransfer)) return null;
  const page = pageForPicture(clientX, clientY);
  if (!page) return null;
  const area = besideSidePanels(viewerBounds(page), 0);
  if (clientX < area.left || clientX > area.right || clientY < area.top || clientY > area.bottom) return null;
  const box = page.getBoundingClientRect();
  const left = Math.max(area.left, box.left);
  const top = Math.max(area.top, box.top);
  const shown = new DOMRect(left, top, Math.min(area.right, box.right) - left, Math.min(area.bottom, box.bottom) - top);
  return { page, at: { clientX, clientY }, el: { getBoundingClientRect: () => shown } };
}

/**
 * Files from the computer dropped on an open walk open as walks of their own,
 * one after another, each in a new tab (Survey's drop on an open document). A
 * picture let go over a page goes on that page, as a pasted one does.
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
    resolveTarget: (event) => {
      const spot = pictureSpot(event);
      return spot
        ? { key: `page:${spot.page.getAttribute("data-stroke-layer-page") ?? ""}`, kind: "viewer-picture", el: spot.el, at: spot.at }
        : { key: "viewer", kind: "viewer", el: areaRef.current };
    },
    onDropFiles: (files, target) => {
      if (target?.kind === "viewer-picture" && target.at) dropPicturesOnPage(files, target.at);
      else void openFiles(files);
    },
  });
  return { dropProps: useHeardOnce(dropProps), overlay };
}
