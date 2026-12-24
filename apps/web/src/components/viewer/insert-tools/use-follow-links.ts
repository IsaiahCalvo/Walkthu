"use client";

import { useEffect, useRef } from "react";
import type { MarkLink } from "@/lib/survey-tool-marks";
import type { SheetDocument } from "../survey-engine/sheet-document";
import type { useEngineNavigation } from "../survey-engine/use-engine-navigation";
import { linkRequests } from "./insert-requests";

/** How much of the window a link's area fills when it opens, as Survey's. */
const LINK_AREA_FILL = { fill: 0.92 };

/** Goes where a link points, in a walk that is open for changes or only to look at. */
export function useFollowLinks(
  walkthroughId: string,
  isActive: boolean,
  sheet: SheetDocument | null,
  nav: Pick<ReturnType<typeof useEngineNavigation>, "handleGlideJump" | "handleJumpToMark">,
) {
  const live = useRef({ sheet, nav });
  useEffect(() => {
    live.current = { sheet, nav };
  });
  useEffect(() => {
    if (!isActive) return;
    const follow = (link: MarkLink) => {
      if (link.kind === "url") {
        window.open(link.href, "_blank", "noopener,noreferrer");
        return;
      }
      const { sheet: doc, nav: go } = live.current;
      if (!doc?.pageNumberOf(`${link.floorId}:${link.pageIndex}`)) return;
      if (link.kind === "page") {
        go.handleGlideJump(link.floorId, link.pageIndex);
        return;
      }
      const { x, y, width, height } = link.rect;
      go.handleJumpToMark(link.floorId, link.pageIndex, { xPct: x, yPct: y, wPct: width, hPct: height }, LINK_AREA_FILL);
    };
    return linkRequests.listen(walkthroughId, (request) => {
      if (request.kind === "follow") follow(request.link);
    });
  }, [isActive, walkthroughId]);
}
