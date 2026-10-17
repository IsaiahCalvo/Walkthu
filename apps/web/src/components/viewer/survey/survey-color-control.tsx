"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./survey-color-controls.css";
import CompactColorPicker from "./components/CompactColorPicker";

export type SurveyColorChangeMeta = { phase?: string };

// The picker is Survey's component. Only its anchor belongs to the host app;
// portal it past the tool strips' overflow boundaries, as Survey's chrome does.
export function SurveyColorControl({
  color,
  opacity,
  onChange,
  label = "Color",
  above = false,
  allowTransparent = false,
}: {
  color: string;
  opacity: number;
  onChange: (
    color: string,
    opacity: number,
    meta?: SurveyColorChangeMeta,
  ) => void;
  label?: string;
  above?: boolean;
  allowTransparent?: boolean;
}) {
  const [position, setPosition] = useState<{
    left: number;
    top: number;
  } | null>(null);
  const boundary = useRef<HTMLDivElement | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const close = () => setPosition(null);
  useEffect(() => {
    if (!position) return;
    window.addEventListener("resize", close);
    return () => window.removeEventListener("resize", close);
  }, [position]);
  useLayoutEffect(() => {
    if (!position || !panel.current) return;
    const height = panel.current.offsetHeight;
    const top = above ? position.top - height : position.top;
    panel.current.style.top = `${Math.max(8, Math.min(window.innerHeight - height - 8, top))}px`;
  }, [position, above]);
  return (
    <div ref={boundary} className="relative flex">
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={Boolean(position)}
        onClick={() => {
          if (position) {
            close();
            return;
          }
          const rect = trigger.current!.getBoundingClientRect();
          setPosition({
            left: Math.max(8, Math.min(window.innerWidth - 218, rect.left)),
            top: above ? rect.top - 8 : rect.bottom + 8,
          });
        }}
        className="flex h-8 w-8 items-center justify-center rounded-sm hover:bg-[var(--bg-elev-2)]"
      >
        <span
          className="relative h-5 w-5 overflow-hidden rounded-full border border-white/35"
          style={
            opacity < 1 || color === "transparent"
              ? {
                  backgroundColor: "#fff",
                  backgroundImage:
                    "repeating-conic-gradient(#cfcfcf 0 25%, #fff 0 50%)",
                  backgroundSize: "8px 8px",
                }
              : { background: color }
          }
        >
          <span
            className="absolute inset-0"
            style={{ background: color, opacity }}
          />
        </span>
      </button>
      {position
        ? createPortal(
            <div
              ref={panel}
              data-rich-text-toolbar=""
              role="dialog"
              aria-label={`${label} picker`}
              className="survey-controls fixed z-[150]"
              style={{
                left: position.left,
                top: position.top,
                maxHeight: "calc(100dvh - 16px)",
                overflowY: "auto",
              }}
            >
              <CompactColorPicker
                color={color}
                opacity={opacity}
                onChange={onChange}
                onClose={close}
                outsideBoundaryRef={boundary}
                firstPreset={allowTransparent ? "transparent" : "none"}
                minOpacity={allowTransparent ? 0 : 0.1}
              />
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
