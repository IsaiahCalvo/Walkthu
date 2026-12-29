"use client";

import { useCallback, useId, useRef, useState, type ReactNode } from "react";
import { useBackLayer } from "@/lib/back-layer";
import { useLightPopover } from "@/lib/dismiss-rules";
import { useMenuKeyboard } from "@/lib/menu-keyboard";
import type { FloorRecord } from "@/lib/walkthroughs";
import { PHONE_RAIL_BUTTON, RAIL_MENU_LEFT, railMenuBottom, railMenuMaxHeight } from "./phone-rail-look";
import { setDrawInputSetting, useDrawInputSettings } from "./stroke-layer/draw-input-settings";
import { leavingProps, useExitPresence } from "./use-exit-presence";
import { ViewerShareMenu } from "./viewer-share-menu";
import { ACTION_ICONS } from "@/components/ui/action-icons";
import { setMarksHidden, useMarksHidden } from "./marks-hidden";
import { HistoryGlyph } from "./floor-rail-foot";
import { readPhoneDockHub } from "./phone-dock-store";
import { PhoneRailAccount, usePhoneWalkFrame } from "./phone-walk-frame";
import { MarksEye } from "./view-tool-buttons";
import { useViewerMode } from "./viewer-mode";
import "./phone-rail.css";
import { toolIconMask } from "./survey-tool-icons";

/**
 * The foot of the phone's left rail, as Survey's (SUITE-RULES, "Where things
 * sit": on a phone, Share sits at the foot of the left tool rail, above
 * More). Each menu opens beside the button that opened it.
 *
 * More holds the drawing choices that the desktop keeps at the foot
 * of its right rail, as Survey's phone More does (owner 2026-12-08): Annotate
 * with (Pencil or Touch, or Stylus only) and Hold to shape. Under them, as
 * Survey's: Hide marks, and Rename (a phone has no tab to rename). A file kept
 * on this device says so first; an open walk's save status is the dot on your
 * picture, under More and History.
 */
export function PhoneRailFoot({
  walkthroughId,
  title,
  floors,
  activeFloorId,
  canShare,
  canDraw,
}: {
  walkthroughId: string;
  title: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  /** The share menu shows where the top bar would show it (edit mode). */
  canShare: boolean;
  /** More's drawing choices matter only where marks can be drawn. */
  canDraw: boolean;
}) {
  const sharedLink = useViewerMode().sharedLink !== undefined;
  if (!canShare && !canDraw) return null;
  return (
    <div data-testid="phone-rail-foot" className="flex flex-col items-center gap-[5px]">
      {canShare ? (
        <ViewerShareMenu
          walkthroughId={walkthroughId}
          title={title}
          floors={floors}
          activeFloorId={activeFloorId}
          placement="rail"
        />
      ) : null}
      {canDraw ? <PhoneMoreMenu walkthroughId={walkthroughId} title={title} /> : null}
      {canDraw ? (
        <span className="inline-flex" data-tip="History" data-tip-side="right">
          <button
            type="button"
            data-testid="phone-rail-history"
            aria-label="History"
            disabled={!activeFloorId}
            onClick={() => readPhoneDockHub(walkthroughId)?.showHistory?.()}
            className={PHONE_RAIL_BUTTON}
          >
            <HistoryGlyph size={20} />
          </button>
        </span>
      ) : null}
      {/* Someone on a public link has no account here. */}
      {sharedLink ? null : <PhoneRailAccount walkthroughId={walkthroughId} />}
    </div>
  );
}

const ANNOTATE_WITH: ReadonlyArray<{ stylusOnly: boolean; short: string; label: string; icon: ReactNode }> = [
  {
    stylusOnly: false,
    short: "Pencil or Touch",
    label: "Annotate with Pencil or Touch",
    icon: (
      <g stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V10" />
        <path d="M12 9.5a1.5 1.5 0 0 1 3 0V11" />
        <path d="M15 10.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-.6a6 6 0 0 1-4.8-2.4L4.3 15.5a1.5 1.5 0 0 1 2.3-1.9L9 16" />
      </g>
    ),
  },
  {
    stylusOnly: true,
    short: "Stylus only",
    label: "Stylus / Apple Pencil only",
    icon: (
      <g stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
        <path d="M14.5 5.5l3 3" />
      </g>
    ),
  },
];

/** Survey's menu tick: the row's own ink, not the accent. */
function Tick() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" className="ml-auto shrink-0 text-[var(--ink)]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

// The shared menu row, as the Share menu's: the hover, the press and the
// 2px focus ring all come from globals.css, so no row paints its own.
const ROW = "menu-row flex h-9 w-full items-center rounded-[4px] text-left text-[var(--ink)]";

export function PhoneMoreMenu({ walkthroughId, title }: { walkthroughId: string; title: string }) {
  const frame = usePhoneWalkFrame();
  const { deviceFile } = useViewerMode();
  const marksAreHidden = useMarksHidden();
  const settings = useDrawInputSettings();
  const [open, setOpen] = useState(false);
  const [shown, leaving] = useExitPresence(open);
  const [bottom, setBottom] = useState<number | null>(null);
  const [maxHeight, setMaxHeight] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const close = useCallback(() => setOpen(false), []);
  const headingId = useId();
  const menuKeys = useMenuKeyboard({ open, menuRef, triggerRef, onClose: close });
  useBackLayer(open, close);

  // The shared dismiss rules (lib/dismiss-rules.ts): a press outside closes
  // it and still does its job, a press on the bare page only closes it (R2),
  // Escape closes only the topmost layer (R5).
  useLightPopover(open, {
    refs: [rootRef],
    close: (reason) => {
      setOpen(false);
      if (reason === "escape") triggerRef.current?.focus({ preventScroll: true });
    },
  });

  return (
    <div ref={rootRef} className="relative flex">
      {shown ? (
        <div
          ref={menuRef}
          role={leaving ? undefined : "menu"}
          aria-label={leaving ? undefined : "More document options"}
          data-rail-menu=""
          data-menu-motion="right"
          {...leavingProps(leaving)}
          onKeyDown={menuKeys}
          style={{ left: RAIL_MENU_LEFT, bottom: bottom ?? 8, maxHeight: maxHeight ?? undefined }}
          className="phone-rail-menu fixed z-[90] w-max min-w-56 max-w-[calc(100vw-60px)] max-h-[calc(100dvh-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px)-64px)] overflow-y-auto rounded-[8px] border border-[var(--rule)] bg-[var(--paper)] p-1 shadow-[var(--shadow-popover)]"
        >
          {deviceFile ? (
            <p className="phone-rail-menu__status">
              <span aria-hidden="true" />
              <span>
                <strong>Only on this device</strong>
                Only on this device: sign in and save it to your account to keep it safe.
              </span>
            </p>
          ) : null}
          <div role="group" aria-labelledby={headingId}>
          <p id={headingId} className="phone-rail-menu__heading">Annotate with</p>
          {ANNOTATE_WITH.map((option) => {
            const checked = settings.stylusOnly === option.stylusOnly;
            return (
              <button
                key={option.short}
                type="button"
                role="menuitemradio"
                aria-checked={checked}
                aria-label={option.label}
                onClick={() => {
                  setDrawInputSetting("stylusOnly", option.stylusOnly);
                  setOpen(false);
                  triggerRef.current?.focus({ preventScroll: true });
                }}
                className={ROW}
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" className="shrink-0">
                  {option.icon}
                </svg>
                <span>{option.short}</span>
                {checked ? <Tick /> : null}
              </button>
            );
          })}
          </div>
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={settings.holdToShape}
            onClick={() => {
              setDrawInputSetting("holdToShape", !settings.holdToShape);
              setOpen(false);
              triggerRef.current?.focus({ preventScroll: true });
            }}
            className={ROW}
          >
            {/* Survey's shapes glyph, as its phone More draws this row. */}
            <span
              aria-hidden="true"
              data-mask-icon=""
              className="block h-4 w-4 shrink-0 bg-current"
              style={{
                mask: toolIconMask("/survey-icons/tools/shapes-group.svg"),
                WebkitMask: toolIconMask("/survey-icons/tools/shapes-group.svg"),
              }}
            />
            <span>Hold to shape</span>
            {settings.holdToShape ? <Tick /> : null}
          </button>
          <div role="separator" className="phone-rail-menu__rule" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMarksHidden(!marksAreHidden);
              setOpen(false);
            }}
            className={ROW}
          >
            <MarksEye hidden={marksAreHidden} size={16} />
            <span>{marksAreHidden ? "Show marks" : "Hide marks"}</span>
          </button>
          {frame ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                frame.onRename(walkthroughId, title);
              }}
              className={ROW}
            >
              <span className="flex shrink-0 [&>svg]:h-4 [&>svg]:w-4">{ACTION_ICONS.rename}</span>
              <span>Rename document…</span>
            </button>
          ) : null}
        </div>
      ) : null}
      <span className="inline-flex" data-tip="More document options" data-tip-side="right">
        <button
          ref={triggerRef}
          type="button"
          data-testid="phone-rail-more"
          aria-label="More document options"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={(event) => {
            setBottom(railMenuBottom(event.currentTarget));
            setMaxHeight(railMenuMaxHeight(event.currentTarget));
            setOpen((value) => !value);
          }}
          className={PHONE_RAIL_BUTTON}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
            <circle cx="12" cy="5" r="1.6" />
            <circle cx="12" cy="12" r="1.6" />
            <circle cx="12" cy="19" r="1.6" />
          </svg>
        </button>
      </span>
    </div>
  );
}
