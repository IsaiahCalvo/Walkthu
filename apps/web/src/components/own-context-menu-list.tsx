"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import ListItemContextMenu from "@/vendor/survey-viewer/src/components/ListItemContextMenu";
import { linkMenuItems, selectionMenuItems } from "@/vendor/survey-viewer/src/utils/appContextMenuItems.js";
import "./viewer/survey-panels.css";

export type OwnMenu = { x: number; y: number } & ({ kind: "selection"; text: string } | { kind: "link"; href: string });

/** The app's menu for picked words or a link; own-context-menu.tsx says when. */
export function OwnContextMenuList({ menu, onClose }: { menu: OwnMenu; onClose: () => void }) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  // Scrolling or leaving the window closes it, like a system menu. A layout
  // effect: on a busy computer a wheel can turn between the menu's first paint
  // and a plain effect, and the menu then stayed.
  useLayoutEffect(() => {
    const shut = () => close.current();
    window.addEventListener("blur", shut);
    window.addEventListener("resize", shut);
    window.addEventListener("wheel", shut, { passive: true, capture: true });
    return () => {
      window.removeEventListener("blur", shut);
      window.removeEventListener("resize", shut);
      window.removeEventListener("wheel", shut, { capture: true });
    };
  }, []);
  return (
    <ListItemContextMenu
      point={menu}
      items={menu.kind === "selection" ? selectionMenuItems(menu.text) : linkMenuItems(menu.href)}
      onClose={onClose}
    />
  );
}
