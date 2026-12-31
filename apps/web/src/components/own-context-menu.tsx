"use client";

import { useEffect, useState, type ComponentType } from "react";
import { fetchAhead } from "@/lib/fetch-ahead";
import {
  APP_CONTEXT_MENU_EVENT,
  installNativeContextMenuGuard,
} from "@/vendor/survey-viewer/src/utils/nativeContextMenuGuard.js";
import { installHeldRowMenu } from "@/vendor/survey-viewer/src/utils/heldRowMenu.js";
import type { OwnMenu } from "./own-context-menu-list";

const loadList = () => import("./own-context-menu-list");

/**
 * The browser's own right-click menu never shows in the app (owner Nov 12, by
 * Survey's guard): a mark, a row or a page opens its own menu, picked words get
 * Copy, a link gets Open link and Copy link, and empty space gets nothing. A
 * field that takes words keeps the browser's menu, which holds the spelling.
 * Mounted once in the root layout.
 */
export function OwnContextMenu() {
  const [menu, setMenu] = useState<OwnMenu | null>(null);
  const [List, setList] = useState<ComponentType<{ menu: OwnMenu; onClose: () => void }> | null>(null);

  useEffect(() => {
    const ready = async () => {
      const loaded = await loadList();
      setList(() => loaded.OwnContextMenuList);
    };
    const open = (event: Event) => {
      setMenu((event as CustomEvent<OwnMenu>).detail);
      void ready().catch(() => setMenu(null));
    };
    const removeGuard = installNativeContextMenuGuard(window) as () => void;
    // An iPad never sends a right click for a held finger: a row marked
    // data-held-menu gets one after 380 ms, as in Survey.
    const removeHold = installHeldRowMenu(window) as () => void;
    window.addEventListener(APP_CONTEXT_MENU_EVENT, open);
    const stopFetching = fetchAhead([ready]);
    return () => {
      removeGuard();
      removeHold();
      window.removeEventListener(APP_CONTEXT_MENU_EVENT, open);
      stopFetching();
    };
  }, []);

  return menu && List ? <List key={`${menu.x},${menu.y}`} menu={menu} onClose={() => setMenu(null)} /> : null;
}
