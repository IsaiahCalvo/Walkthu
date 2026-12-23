import type { ReactNode } from "react";

/** Survey's sizes: a 20px disc in a 44px target, 8px apart. */
const TARGET = 44;
const PAIR_WIDTH = TARGET * 2 + 8;
const BOX_GAP = 4;
const EDGE_MARGIN = 8;

/**
 * The cross and the tick under a text box open for typing, as Survey's: the
 * cross throws away what was typed since the box opened, the tick keeps it.
 */
export function TextEditActions({
  box,
  page,
  scale,
  onCancel,
  onKeep,
}: {
  box: { x: number; y: number; w: number; h: number };
  page: { w: number; h: number };
  /** Page px in one screen px, so the pair stays one size at every zoom. */
  scale: number;
  onCancel: () => void;
  onKeep: () => void;
}) {
  const width = PAIR_WIDTH * scale;
  const height = TARGET * scale;
  const below = box.y + box.h + BOX_GAP * scale;
  const top = below + height > page.h ? Math.max(0, box.y - BOX_GAP * scale - height) : below;
  const margin = EDGE_MARGIN * scale;
  const left = Math.max(margin, Math.min(box.x + box.w / 2 - width / 2, page.w - width - margin));
  return (
    <div
      data-text-edit-actions=""
      // The box keeps the caret, and the page never sees the press.
      onPointerDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onMouseDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      style={{
        position: "absolute",
        left,
        top,
        width: PAIR_WIDTH,
        height: TARGET,
        display: "flex",
        justifyContent: "space-between",
        transform: `scale(${scale})`,
        transformOrigin: "0 0",
        zIndex: 69,
        pointerEvents: "auto",
      }}
    >
      <ActionDisc label="Discard changes" onPress={onCancel} fill="#ffffff" edge="#cbd5e1" ink="#475569">
        <path d="M18 6 6 18M6 6l12 12" />
      </ActionDisc>
      <ActionDisc label="Keep text" onPress={onKeep} fill="#2563eb" edge="#1d4ed8" ink="#ffffff">
        <path d="M20 6 9 17l-5-5" />
      </ActionDisc>
    </div>
  );
}

function ActionDisc({
  label,
  onPress,
  fill,
  edge,
  ink,
  children,
}: {
  label: string;
  onPress: () => void;
  fill: string;
  edge: string;
  ink: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      data-tip={label}
      data-tip-side="below"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onPress();
      }}
      className="flex h-11 w-11 items-center justify-center"
    >
      <span
        className="flex h-5 w-5 items-center justify-center rounded-full"
        style={{ background: fill, border: `1px solid ${edge}`, boxShadow: "0 1px 3px rgba(15,23,42,0.28)" }}
      >
        <svg width={10} height={10} viewBox="0 0 24 24" fill="none" stroke={ink} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          {children}
        </svg>
      </span>
    </button>
  );
}
