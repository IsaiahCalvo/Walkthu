"use client";

import { useRef, type ReactNode } from "react";
import { useMenuKeyboard } from "@/lib/menu-keyboard";
import PhoneSheet from "@/vendor/survey-viewer/src/mobile/PhoneSheet";
import "@/vendor/survey-viewer/src/mobile/ShareSheet.css";
import { ShareDrawerLook } from "./share-menu-icons";
import "./share-drawer.css";

/**
 * The phone's Share drawer, as Survey's (its src/mobile/ShareSheet.jsx,
 * KAL-1064): the Share menu's own rows and order. Two of a kind stand side by
 * side and the exports are tiles, so nothing scrolls. Survey's rows close the
 * drawer when picked; a Walkthru row that has to make a file first keeps it
 * open, with its spinner and any problem under the rows.
 */
export function ShareDrawer({ open, onClose, share, send, exports, drives, rest }: {
  open: boolean;
  onClose: () => void;
  share: ReactNode;
  send: ReactNode;
  exports: ReactNode;
  drives: ReactNode;
  rest: ReactNode;
}) {
  return (
    <PhoneSheet open={open} onClose={onClose} title="Share" label="Share or export" className="is-share" data-share-sheet="true">
      <ShareDrawerLook.Provider value>
        <Rows onClose={onClose}>
          {share ? <div role="group" className="share-sheet__group"><div className="share-sheet__rows">{share}</div></div> : null}
          {send ? <div role="group" className="share-sheet__group"><div className="share-sheet__pair">{send}</div></div> : null}
          <Capped cap="Export" kind="tiles">{exports}</Capped>
          {drives ? <Capped cap="Save to" kind="pair">{drives}</Capped> : null}
          {rest ? <div role="group" className="share-sheet__group"><div className="share-sheet__rows">{rest}</div></div> : null}
        </Rows>
      </ShareDrawerLook.Provider>
    </PhoneSheet>
  );
}

function Capped({ cap, kind, children }: { cap: string; kind: "tiles" | "pair"; children: ReactNode }) {
  return (
    <div role="group" aria-label={cap} className="share-sheet__group">
      <p className="share-sheet__cap" aria-hidden="true">{cap}</p>
      <div className={`share-sheet__${kind}`}>{children}</div>
    </div>
  );
}

function Rows({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  // The sheet gives focus back to what opened it.
  const keys = useMenuKeyboard({ open: true, menuRef: ref, triggerRef: ref, onClose });
  return <div role="menu" tabIndex={-1} aria-label="Share or export" className="share-sheet outline-none" ref={ref} onKeyDown={keys}>{children}</div>;
}
