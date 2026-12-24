"use client";

import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { LINK_BORDER_PT, LINK_FILL, numberedLink, savedLink, type LinkPages, type NumberedLink } from "@/lib/link-marks";
import type { LinkStyle, MarkLink } from "@/lib/survey-tool-marks";
import LinkToolHostJsx from "@/vendor/survey-viewer/src/components/LinkToolHost.jsx";
import { LINK_BOX_DRAWN_EVENT, LINK_EDIT_EVENT } from "@/vendor/survey-viewer/src/utils/linkTool.js";
import { ptToPagePx } from "../markup-units";
import type { ToolId } from "../viewer-toolbar";
import { linkRequests, markRequests, type PageBox } from "./insert-requests";

type LinkLook = { link: NumberedLink; style: LinkStyle; color: string };
/** The mark Survey's host builds for a drawn box. */
type SurveyLinkMark = { stroke: string; data: { link: NumberedLink; linkStyle: LinkStyle } };

const LinkToolHost = LinkToolHostJsx as unknown as ComponentType<{
  isActive: boolean;
  numPages: number;
  activeTool: string;
  setActiveTool: (tool: ToolId) => void;
  selectedLink: ({ id: string } & LinkLook) | null;
  onPatchSelectedLink: (change: Partial<LinkLook>) => void;
}>;

function linkStroke(box: PageBox, link: MarkLink, color: string) {
  const at = (x: number, y: number) => ({ xPct: box.x + x * box.width, yPct: box.y + y * box.height });
  const points = [at(0, 0), at(1, 0), at(1, 1), at(0, 1), at(0, 0)];
  return {
    points,
    geometry: { type: "centerline" as const, segments: [points] },
    color: color.toLowerCase(),
    opacity: 1,
    widthPx: ptToPagePx(LINK_BORDER_PT),
    shape: { kind: "rect" as const, ...LINK_FILL },
    link,
  };
}

/** Survey's Hyperlink tool: the box is drawn by the marks layer, the card asks where it goes. */
export function LinkTool({
  walkthroughId,
  isActive,
  activeTool,
  onToolChange,
  numPages,
  pages,
  onFollow,
}: {
  walkthroughId: string;
  isActive: boolean;
  activeTool: ToolId;
  onToolChange: (tool: ToolId) => void;
  numPages: number;
  pages: LinkPages & { numberOfKey: (pageKey: string) => number };
  onFollow: (link: MarkLink) => void;
}) {
  const [editing, setEditing] = useState<{ annotationId: string; link: MarkLink; color: string } | null>(null);
  const live = useRef({ pages, onFollow });
  useEffect(() => {
    live.current = { pages, onFollow };
  });

  useEffect(() => {
    if (!isActive) return;
    return linkRequests.listen(walkthroughId, (request) => {
      const { pages: doc, onFollow: follow } = live.current;
      if (request.kind === "follow") {
        follow(request.link);
        return;
      }
      if (request.kind === "edit") {
        setEditing(request);
        return;
      }
      const pageNumber = doc.numberOfKey(request.pageKey);
      const size = doc.sizeOf(pageNumber);
      if (!pageNumber || !size) return;
      const { box } = request;
      window.dispatchEvent(
        new CustomEvent(LINK_BOX_DRAWN_EVENT, {
          detail: {
            pageNumber,
            id: crypto.randomUUID(),
            box: {
              x: box.x * size.width,
              y: box.y * size.height,
              width: box.width * size.width,
              height: box.height * size.height,
            },
            commit: (mark: SurveyLinkMark) => {
              const link = savedLink(mark.data.link, mark.data.linkStyle, live.current.pages);
              if (link) markRequests.send({ walkthroughId, kind: "place", pageKey: request.pageKey, stroke: linkStroke(box, link, mark.stroke) });
            },
          },
        }),
      );
    });
  }, [isActive, walkthroughId]);

  const selectedLink = useMemo(() => {
    if (!editing) return null;
    // A page that is gone leaves its link on the Page tab, with no number.
    const link = numberedLink(editing.link, pages) ?? { kind: "page" as const, page: 1 };
    return { id: editing.annotationId, link, style: editing.link.style ?? ("box" as const), color: editing.color };
  }, [editing, pages]);
  // The host reads the picked link when it is asked to edit it.
  useEffect(() => {
    if (selectedLink) window.dispatchEvent(new CustomEvent(LINK_EDIT_EVENT));
    // Only a new ask opens the card.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  return (
    <LinkToolHost
      isActive={isActive}
      numPages={Math.max(1, numPages)}
      activeTool={activeTool}
      setActiveTool={onToolChange}
      selectedLink={selectedLink}
      onPatchSelectedLink={({ link, style, color }) => {
        if (!editing || !link) return;
        const next = savedLink(link, style, pages);
        if (next) markRequests.send({ walkthroughId, kind: "link", annotationId: editing.annotationId, link: next, color: color?.toLowerCase() });
      }}
    />
  );
}
