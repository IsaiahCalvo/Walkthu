"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import DismissBarrierJs from "@/vendor/survey-viewer/src/components/DismissBarrier";
import "@/vendor/survey-viewer/src/TabBar.css";

// Survey's tab menu and its list of every open document (Survey:
// src/TabBar.jsx, TabContextMenu and TabListPanel; its TabBar.css is
// mirrored). Survey's Download is Export here, the suite's word for it, and
// opens the document's own Share and export menu.

const DismissBarrier = DismissBarrierJs as unknown as ComponentType<{
  onDismiss: () => void;
  insideRefs?: RefObject<HTMLElement | null>[];
}>;

export type TabMenuPoint = {
  x: number;
  y: number;
  /** Set when a key opened the menu: focus goes back to the tab after it. */
  returnFocus: HTMLElement | null;
};

export type TabMenuAction = "close" | "closeOthers" | "closeAll" | "download" | "rename";

const TAB_MENU_ITEMS: ReadonlyArray<{ action: TabMenuAction; label: string } | null> = [
  { action: "close", label: "Close tab" },
  { action: "closeOthers", label: "Close other tabs" },
  { action: "closeAll", label: "Close all tabs" },
  null,
  { action: "download", label: "Export PDF" },
  { action: "rename", label: "Rename document" },
];

/** Up, Down, Home and End move between a pop-up's enabled rows. */
function moveFocusAmong(event: KeyboardEvent, container: HTMLElement | null, selector: string) {
  const items = Array.from(container?.querySelectorAll<HTMLButtonElement>(selector) ?? []).filter((node) => !node.disabled);
  if (!items.length) return false;
  const index = items.indexOf(document.activeElement as HTMLButtonElement);
  const next =
    event.key === "ArrowDown" ? items[(index + 1) % items.length]
    : event.key === "ArrowUp" ? items[(index - 1 + items.length) % items.length]
    : event.key === "Home" ? items[0]
    : event.key === "End" ? items[items.length - 1]
    : null;
  if (!next) return false;
  event.preventDefault();
  next.focus();
  return true;
}

export function TabContextMenu({
  at,
  name,
  documentCount,
  canRename = true,
  onAction,
  onClose,
}: {
  at: TabMenuPoint;
  name: string;
  documentCount: number;
  /** False for a document this person may only look at, or a locked one. */
  canRename?: boolean;
  onAction: (action: TabMenuAction) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const menu = ref.current?.getBoundingClientRect();
    if (!menu) return;
    const width = menu.width || 200;
    const height = menu.height || 180;
    const below = at.y + 2;
    setPlace({
      left: Math.max(8, Math.min(at.x, window.innerWidth - width - 8)),
      top: below + height > window.innerHeight - 8 ? Math.max(8, at.y - height - 2) : below,
    });
  }, [at]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      ref.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(frame);
      if (at.returnFocus?.isConnected) at.returnFocus.focus({ preventScroll: true });
    };
  }, [at]);

  return createPortal(
    <>
      <DismissBarrier insideRefs={[ref]} onDismiss={onClose} />
      <div
        ref={ref}
        role="menu"
        aria-label={`${name} tab`}
        data-tab-context-menu=""
        className="tab-strip-menu"
        style={place ?? { left: at.x, top: at.y, visibility: "hidden" }}
        onContextMenu={(event) => event.preventDefault()}
        onKeyDown={(event) => {
          if (moveFocusAmong(event, ref.current, '[role="menuitem"]')) return;
          if (event.key === "Tab") {
            event.preventDefault();
            onClose();
          }
        }}
      >
        {TAB_MENU_ITEMS.map((item, index) =>
          item ? (
            <button
              key={item.action}
              type="button"
              role="menuitem"
              className="tab-strip-menu__item"
              disabled={(item.action === "closeOthers" && documentCount < 2) || (item.action === "rename" && !canRename)}
              onClick={() => {
                onClose();
                onAction(item.action);
              }}
            >
              {item.label}
            </button>
          ) : (
            <div key={`rule-${index}`} role="separator" className="tab-strip-menu__rule" />
          ),
        )}
      </div>
    </>,
    document.body,
  );
}

export type OpenDocument = { walkthroughId: string; name: string };

/** The "N" button at the strip's end, there only when the tabs don't fit. */
export function OpenDocumentsButton({
  documents,
  activeId,
  onPick,
  onCloseTab,
  onCloseAll,
}: {
  documents: readonly OpenDocument[];
  activeId: string | null;
  onPick: (walkthroughId: string) => void;
  onCloseTab: (walkthroughId: string) => void;
  onCloseAll: () => void;
}) {
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const [anchor, setAnchor] = useState<{ right: number; bottom: number } | null>(null);
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="tab-strip-overflow"
        aria-label={`All open documents (${documents.length})`}
        aria-haspopup="dialog"
        aria-expanded={anchor !== null}
        aria-controls={anchor ? "tab-strip-list" : undefined}
        data-tab-strip-overflow=""
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setAnchor((open) => (open ? null : { right: rect.right, bottom: rect.bottom }));
        }}
      >
        <span>{documents.length}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {anchor ? (
        <OpenDocumentsList
          anchor={anchor}
          buttonRef={buttonRef}
          documents={documents}
          activeId={activeId}
          onPick={onPick}
          onCloseTab={onCloseTab}
          onCloseAll={onCloseAll}
          onClose={() => setAnchor(null)}
        />
      ) : null}
    </>
  );
}

function OpenDocumentsList({
  anchor,
  buttonRef,
  documents,
  activeId,
  onPick,
  onCloseTab,
  onCloseAll,
  onClose,
}: Parameters<typeof OpenDocumentsButton>[0] & {
  anchor: { right: number; bottom: number };
  buttonRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const current =
        ref.current?.querySelector<HTMLElement>('[aria-current="page"] .tab-strip-list__open') ??
        ref.current?.querySelector<HTMLElement>(".tab-strip-list__open");
      current?.scrollIntoView?.({ block: "nearest" });
      current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return createPortal(
    <>
      <DismissBarrier insideRefs={[ref, buttonRef]} onDismiss={onClose} />
      <div
        ref={ref}
        id="tab-strip-list"
        role="dialog"
        aria-label="Open documents"
        data-tab-list-panel=""
        className="tab-strip-list"
        style={{ left: Math.max(8, Math.min(anchor.right - 300, window.innerWidth - 308)), top: anchor.bottom + 4 }}
        onKeyDown={(event) => moveFocusAmong(event, ref.current, ".tab-strip-list__open")}
      >
        <div className="tab-strip-list__head">
          <span>{`Open documents (${documents.length})`}</span>
          <button
            type="button"
            className="tab-strip-list__close-all"
            onClick={() => {
              onClose();
              onCloseAll();
            }}
          >
            Close all
          </button>
        </div>
        <div className="tab-strip-list__rows" role="list">
          {documents.map((document) => (
            <div
              key={document.walkthroughId}
              role="listitem"
              className="tab-strip-list__row"
              aria-current={document.walkthroughId === activeId ? "page" : undefined}
            >
              <button
                type="button"
                className="tab-strip-list__open"
                data-plain-states
                onClick={() => {
                  onClose();
                  onPick(document.walkthroughId);
                }}
                onAuxClick={(event) => {
                  if (event.button !== 1) return;
                  event.preventDefault();
                  onCloseTab(document.walkthroughId);
                }}
              >
                <span className="tab-strip-list__dot tab-strip-list__dot--none" aria-hidden="true" />
                <span className="tab-strip-list__name" data-tip={document.name} data-tip-side="left">
                  {document.name}
                </span>
              </button>
              <button
                type="button"
                className="tab-strip-list__x"
                data-plain-states
                aria-label={`Close ${document.name}`}
                onClick={() => onCloseTab(document.walkthroughId)}
              >
                <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                  <path d="m3 3 10 10M13 3 3 13" />
                </svg>
              </button>
            </div>
          ))}
        </div>
      </div>
    </>,
    document.body,
  );
}
