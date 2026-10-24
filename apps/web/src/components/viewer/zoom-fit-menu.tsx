"use client";

import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import DismissBarrier from "./survey/components/DismissBarrier";
import { SurveyIcon } from "./survey/SurveyIcon";
import "./survey/survey-dropdown-controls.css";
import { useTooltip } from "./survey/tabs/Tooltip";
import { FitIcon } from "./zoom-control-primitives";
import {
  FIT_OPTIONS,
  getFitLabel,
  getRailFitMenuStyle,
  getSelectedFitMode,
  type FitMode,
  type ZoomMode,
} from "./zoom-controls-model";

export function ZoomFitMenu({
  zoomMode,
  placement,
  railOpen,
  onFitPage,
  onFitWidth,
  onFitHeight,
}: {
  zoomMode: ZoomMode;
  placement: "floating" | "rail";
  railOpen: boolean;
  onFitPage: () => void;
  onFitWidth: () => void;
  onFitHeight: () => void;
}) {
  const tip = useTooltip();
  const [fitOpen, setFitOpen] = useState(false);
  const fitButtonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuStyle, setMenuStyle] = useState<CSSProperties | null>(null);
  const activeMenuStyle = fitOpen && placement === "rail" ? menuStyle : null;
  const selectedFitMode = getSelectedFitMode(zoomMode);
  const fitHandlers: Record<FitMode, () => void> = {
    "fit-page": onFitPage,
    "fit-width": onFitWidth,
    "fit-height": onFitHeight,
  };

  const updateRailMenuStyle = useCallback(() => {
    const buttonRect = fitButtonRef.current?.getBoundingClientRect();
    if (!buttonRect) return;
    setMenuStyle(getRailFitMenuStyle({ buttonRect, railOpen }));
  }, [railOpen]);

  useLayoutEffect(() => {
    if (!fitOpen || placement !== "rail") return;
    const frame = window.requestAnimationFrame(updateRailMenuStyle);
    return () => window.cancelAnimationFrame(frame);
  }, [fitOpen, placement, updateRailMenuStyle]);

  return (
    <div
      ref={menuRef}
      className={`survey-controls relative ${railOpen ? "h-8 min-w-[104px]" : "flex h-6 items-center"}`}
    >
      {fitOpen ? (
        <div
          data-testid="fit-menu"
          role="menu" aria-label="Fit modes"
          className="absolute z-[6500] min-w-[140px] rounded-[var(--radius-md)] border border-[var(--border-1)] bg-[var(--surface-2)] p-0.5 shadow-[var(--shadow-popover)]"
          style={
            activeMenuStyle ??
            (railOpen
              ? {
                  bottom: "100%",
                  left: 0,
                  width: "100%",
                  marginBottom: 6,
                }
              : {
                  bottom: 0,
                  right: "100%",
                  width: 144,
                  marginRight: 4,
                })
          }
        >
          <DismissBarrier insideRefs={[menuRef]} onDismiss={() => setFitOpen(false)} menu />
          {FIT_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => {
                fitHandlers[option.id]();
                setFitOpen(false);
              }}
              data-active={zoomMode === option.id}
              role="menuitemradio" aria-checked={zoomMode === option.id}
              className="flex min-h-7 w-full items-center justify-between gap-2 rounded px-[9px] py-1 text-left text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] data-[active=true]:text-[var(--text-primary)]"
            >
              <span>{option.label}</span>
              {zoomMode === option.id ? <SurveyIcon name="check" size={14} /> : null}
            </button>
          ))}
        </div>
      ) : null}
      <button
        ref={fitButtonRef}
        type="button"
        onClick={() => {
          if (!fitOpen && placement === "rail") {
            updateRailMenuStyle();
          }
          setFitOpen((open) => !open);
        }}
        aria-label="Fit options"
        {...tip(`Page fit: ${getFitLabel(zoomMode)}`, railOpen ? "above" : "left")}
        aria-haspopup="menu"
        aria-expanded={fitOpen}
        data-active={zoomMode !== "custom"}
        className={`${railOpen ? "h-8" : "h-6"} rounded-md text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] data-[active=true]:text-[var(--text-primary)] ${railOpen ? "flex w-full items-center justify-between gap-1 px-1.5" : "relative w-9"}`}
      >
        {railOpen ? (
          <>
            <FitIcon mode={selectedFitMode} />
            <span>{getFitLabel(zoomMode)}</span>
          </>
        ) : null}
        <SurveyIcon name={railOpen ? "chevronDown" : "chevronLeft"} size={10}
          style={railOpen ? undefined : { position: "absolute", left: 2, top: 0, bottom: 0, margin: "auto 0" }} />
        {!railOpen ? (
          <span className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2">
            <FitIcon mode={selectedFitMode} />
          </span>
        ) : null}
      </button>
    </div>
  );
}
