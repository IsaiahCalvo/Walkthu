"use client";
import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { movePageKeys } from "@/lib/page-order";
import type { SheetEntry } from "./floor-rail-model";
type Clipboard = { keys: string[]; type: "cut" | "copy" };
type PageActions = {
  entries: SheetEntry[];
  pending: boolean;
  clipboard: Clipboard;
  run: (action: string, keys: string[], anchor?: string) => Promise<boolean>;
};
const Context = createContext<PageActions | null>(null);
export function usePageActions() {
  return useContext(Context);
}
export function PageActionsProvider({
  entries,
  pending,
  enabled,
  onAction,
  onOrderChange,
  children,
}: {
  entries: SheetEntry[];
  pending: boolean;
  enabled: boolean;
  onAction: (
    action: string,
    keys: string[],
    anchor?: string,
  ) => Promise<boolean>;
  onOrderChange: (keys: string[]) => Promise<boolean>;
  children: ReactNode;
}) {
  const [clipboard, setClipboard] = useState<Clipboard>({
    keys: [],
    type: "cut",
  });
  const value = useMemo<PageActions>(
    () => ({
      entries,
      pending,
      clipboard,
      run: async (action, selection, anchor) => {
        if (!enabled || pending) return false;
        const keys = entries.map((entry) => entry.key),
          selected = selection.filter((key) => keys.includes(key));
        if (action === "cut" || action === "copy") {
          setClipboard({ keys: selected, type: action });
          return true;
        }
        if (action === "pasteAbove" || action === "pasteBelow") {
          if (!anchor) return false;
          const copied = clipboard.keys.filter((key) => keys.includes(key));
          if (!copied.length) return false;
          if (clipboard.type === "copy")
            return onAction(action, copied, anchor);
          const saved = await onOrderChange(
            movePageKeys(
              keys,
              copied,
              anchor,
              action === "pasteAbove" ? "before" : "after",
            ),
          );
          if (saved) setClipboard({ keys: [], type: "cut" });
          return saved;
        }
        if (action === "moveUp" || action === "moveDown") {
          const current = anchor ?? selected[0],
            target =
              keys[
                keys.indexOf(current ?? "") + (action === "moveUp" ? -1 : 1)
              ];
          return target
            ? onOrderChange(
                movePageKeys(
                  keys,
                  selected,
                  target,
                  action === "moveUp" ? "before" : "after",
                ),
              )
            : false;
        }
        return onAction(action, selected, anchor);
      },
    }),
    [entries, pending, enabled, clipboard, onAction, onOrderChange],
  );
  return <Context value={enabled ? value : null}>{children}</Context>;
}
