"use client";

import { useRef, type ReactNode, type Ref } from "react";
import { usePhoneBackLayer } from "@/lib/back-layer";
import { useLightPopover } from "@/lib/dismiss-rules";
import { PageGridMenu } from "@/vendor/survey-viewer/src/components/PageGridSettings.jsx";
import { PaperOverlayGlyph, PaperOverlayMenu } from "@/vendor/survey-viewer/src/components/PaperOverlayMenu.jsx";
import { ThinLinesGlyph, ThinLinesMenu } from "@/vendor/survey-viewer/src/components/ThinLinesMenu.jsx";
import { usePageGrid } from "./page-grid";
import { viewToolLook, viewToolWord } from "./view-card-layout";
import { STRIP_CELL } from "./view-tool-buttons";
import "./paper-overlays.css";
import "./thin-lines.css";

// The View card's Paper, Thin PDF lines and Page grid buttons. Each opens
// Survey's own card beside the View card (the mirrored PaperOverlayMenu.jsx,
// ThinLinesMenu.jsx and PageGridSettings.jsx). Walkthru's part is the button,
// and telling the shared dismiss rules that a card is open: Escape and the
// phone's Back close it first, then the View card.

type RenderArgs = { open: boolean; ref: Ref<HTMLButtonElement>; onClick: () => void; on?: boolean };

function ToolButton({
  name,
  tip,
  on,
  open,
  calm,
  phone,
  testId,
  buttonRef,
  onClick,
  children,
}: {
  name: string;
  tip: string;
  on: boolean;
  open: boolean;
  calm: boolean;
  phone: boolean;
  testId: string;
  buttonRef: Ref<HTMLButtonElement>;
  onClick: () => void;
  children: ReactNode;
}) {
  const own = useRef<HTMLButtonElement | null>(null);
  // The card's own listener closes it on a press outside. Escape and a press
  // on the bare page stop at the shared rules, so they close it from here.
  useLightPopover(open, {
    refs: [{ get current() { return own.current?.closest(".page-grid-menu") ?? null; } }],
    close: (reason, event) => {
      if (reason === "outside" || isValueMenuPress(event)) return;
      onClick();
      if (reason === "escape") own.current?.focus();
    },
  });
  usePhoneBackLayer(open, onClick);
  return (
    <button
      ref={(node) => {
        own.current = node;
        if (typeof buttonRef === "function") buttonRef(node);
        else if (buttonRef) buttonRef.current = node;
      }}
      type="button"
      data-testid={testId}
      data-strip-item
      aria-label={tip}
      aria-haspopup="dialog"
      aria-expanded={open}
      data-tip={open ? undefined : tip}
      data-tip-side="above"
      data-on={on || open ? "true" : undefined}
      onClick={onClick}
      className={
        calm ? viewToolLook(phone).tool : `${STRIP_CELL} ${on ? "text-[var(--accent)]" : "text-[var(--text-secondary)]"}`
      }
    >
      {children}
      {calm ? <span className={viewToolLook(phone).word}>{viewToolWord(name, true)}</span> : null}
    </button>
  );
}

/** A press in a value list opened from inside the View card (the grid's unit
 * list sits on the page's body) is the card's own press. */
export function isValueMenuPress(event: Event | undefined): boolean {
  return event?.target instanceof Element && Boolean(event.target.closest(".value-select__menu"));
}

export function PaperButton({ calm = false, phone = false }: { calm?: boolean; phone?: boolean }) {
  return (
    <PaperOverlayMenu
      renderButton={({ open, ref, onClick, on }: RenderArgs) => (
        <ToolButton name="Paper" tip="Paper" on={Boolean(on)} open={open} calm={calm} phone={phone} testId="paper-overlay-toggle" buttonRef={ref} onClick={onClick}>
          <PaperOverlayGlyph size={18} />
        </ToolButton>
      )}
    />
  );
}

export function ThinLinesButton({ calm = false, phone = false }: { calm?: boolean; phone?: boolean }) {
  return (
    <ThinLinesMenu
      renderButton={({ open, ref, onClick, on }: RenderArgs) => (
        <ToolButton name="Thin lines" tip="Thin PDF lines" on={Boolean(on)} open={open} calm={calm} phone={phone} testId="thin-lines-toggle" buttonRef={ref} onClick={onClick}>
          <ThinLinesGlyph size={18} />
        </ToolButton>
      )}
    />
  );
}

export function PageGridButton({ calm = false, phone = false }: { calm?: boolean; phone?: boolean }) {
  const [enabled, on, toggle] = usePageGrid();
  if (!enabled) return null;
  return (
    <PageGridMenu
      on={on}
      toggle={toggle}
      renderButton={({ open, ref, onClick }: RenderArgs) => (
        <ToolButton name="Page grid" tip="Page grid" on={on} open={open} calm={calm} phone={phone} testId="page-grid-toggle" buttonRef={ref} onClick={onClick}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth="1.5">
            <rect x="4" y="4" width="16" height="16" rx="2" />
            <path d="M9.33 4v16M14.67 4v16M4 9.33h16M4 14.67h16" />
          </svg>
        </ToolButton>
      )}
    />
  );
}
