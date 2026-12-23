"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useBackLayer } from "@/lib/back-layer";
import { useLightPopover } from "@/lib/dismiss-rules";
import { setDrawInputSetting, useDrawInputSettings } from "./stroke-layer/draw-input-settings";
import { leavingProps, useExitPresence } from "./use-exit-presence";
import { useMenuKeyboard } from "@/lib/menu-keyboard";
import { RAIL_BUTTON } from "./zoom-control-primitives";
import "./drawing-preferences.css";

const TOUCH =
  "M22 14a8 8 0 0 1-8 8M18 11v-1a2 2 0 0 0-4 0M14 10V9a2 2 0 0 0-4 0v1M10 9.5V4a2 2 0 0 0-4 0v10M18 11a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15";
const PENCIL =
  "M21.17 6.81a1 1 0 0 0-3.98-3.98L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5zM15 5l4 4";
const TICK = "M20 6L9 17L4 12";

const MODES = [
  { stylusOnly: false, short: "Pencil or Touch", label: "Annotate with Pencil or Touch", icon: TOUCH },
  { stylusOnly: true, short: "Stylus only", label: "Stylus / Apple Pencil only", icon: PENCIL },
] as const;

function Glyph({ d, size }: { d: string; size: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

/**
 * Survey's Drawing preferences (PencilModeControl.jsx), at the foot of the
 * right rail. A phone has the same choices in its rail's More menu.
 */
export function DrawingPreferences() {
  const settings = useDrawInputSettings();
  const [open, setOpen] = useState(false);
  const [shown, leaving] = useExitPresence(open);
  const [place, setPlace] = useState<{ right: number; bottom: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const close = useCallback(() => setOpen(false), []);
  const menuKeys = useMenuKeyboard({ open, menuRef, triggerRef: buttonRef, onClose: close });
  useBackLayer(open, close);
  useLightPopover(open, {
    refs: [buttonRef, menuRef],
    close: (reason) => {
      setOpen(false);
      if (reason === "escape") buttonRef.current?.focus({ preventScroll: true });
    },
  });
  useLayoutEffect(() => {
    if (!open) return;
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPlace({
      right: Math.round(window.innerWidth - rect.left + 6),
      bottom: Math.round(Math.max(8, window.innerHeight - rect.bottom)),
    });
  }, [open]);
  const pick = (change: () => void) => {
    change();
    setOpen(false);
    buttonRef.current?.focus({ preventScroll: true });
  };
  const current = MODES.find((mode) => mode.stylusOnly === settings.stylusOnly) ?? MODES[0];
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={RAIL_BUTTON}
        aria-label={`Drawing preferences: ${current.short}`}
        aria-haspopup="menu"
        aria-expanded={open}
        data-tip={open ? "" : "Drawing preferences"}
        data-tip-side="left"
        onClick={() => setOpen((value) => !value)}
      >
        <Glyph d={current.icon} size={14} />
      </button>
      {shown && place
        ? createPortal(
            <div
              ref={menuRef}
              role={leaving ? undefined : "menu"}
              aria-label={leaving ? undefined : "Drawing preferences"}
              {...leavingProps(leaving)}
              onKeyDown={menuKeys}
              style={place}
              className="drawing-preferences"
            >
              {MODES.map((mode) => {
                const checked = mode === current;
                return (
                  <button
                    key={mode.short}
                    type="button"
                    role="menuitemradio"
                    aria-checked={checked}
                    onClick={() => pick(() => setDrawInputSetting("stylusOnly", mode.stylusOnly))}
                  >
                    <span className="drawing-preferences__tick">{checked ? <Glyph d={TICK} size={14} /> : null}</span>
                    <span className="drawing-preferences__label">{mode.label}</span>
                    <span className="drawing-preferences__glyph"><Glyph d={mode.icon} size={15} /></span>
                  </button>
                );
              })}
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={settings.holdToShape}
                onClick={() => pick(() => setDrawInputSetting("holdToShape", !settings.holdToShape))}
              >
                <span className="drawing-preferences__tick">{settings.holdToShape ? <Glyph d={TICK} size={14} /> : null}</span>
                <span className="drawing-preferences__label">Hold to shape</span>
              </button>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
