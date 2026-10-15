"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { FitIcon } from "./zoom-control-primitives";
import {
  FIT_OPTIONS,
  getFitLabel,
  getRailFitMenuStyle,
  getSelectedFitMode,
  type FitMode,
  type ZoomMode,
} from "./zoom-controls-model";
import styles from "./zoom-controls.module.css";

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
  const [fitOpen, setFitOpen] = useState(false);
  const fitButtonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const keyboardOpen = useRef(false);
  const menuId = useId();
  const [menuStyle, setMenuStyle] = useState<CSSProperties | null>(null);
  const activeMenuStyle = fitOpen && placement === "rail" ? menuStyle : null;
  const selectedFitMode = getSelectedFitMode(zoomMode);
  const fitHandlers: Record<FitMode, () => void> = {
    "fit-page": onFitPage,
    "fit-width": onFitWidth,
    "fit-height": onFitHeight,
  };

  useEffect(() => {
    if (!fitOpen) return;

    function onPointerDown(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) {
        setFitOpen(false);
      }
    }

    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [fitOpen]);

  const updateRailMenuStyle = useCallback(() => {
    const buttonRect = fitButtonRef.current?.getBoundingClientRect();
    if (!buttonRect) return;
    const menuHeight = popupRef.current?.getBoundingClientRect().height || undefined;
    setMenuStyle(getRailFitMenuStyle({ buttonRect, railOpen, menuHeight }));
  }, [railOpen]);

  function close(restoreFocus: boolean) {
    setFitOpen(false);
    if (restoreFocus) fitButtonRef.current?.focus({ preventScroll: true });
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!fitOpen) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const choices = [...(popupRef.current?.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]') ?? [])];
    if (!choices.length) return;
    const index = choices.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? choices.length - 1
      : (index + (event.key === "ArrowDown" ? 1 : -1) + choices.length) % choices.length;
    event.preventDefault();
    choices[next]?.focus({ preventScroll: true });
  }

  useLayoutEffect(() => {
    if (!fitOpen || !keyboardOpen.current) return;
    const choice = popupRef.current?.querySelector<HTMLButtonElement>('button[data-active="true"]')
      ?? popupRef.current?.querySelector<HTMLButtonElement>("button");
    choice?.focus({ preventScroll: true });
  }, [fitOpen]);

  useLayoutEffect(() => {
    if (!fitOpen || placement !== "rail") return;
    const frame = window.requestAnimationFrame(updateRailMenuStyle);
    window.addEventListener("resize", updateRailMenuStyle);
    window.addEventListener("scroll", updateRailMenuStyle, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", updateRailMenuStyle);
      window.removeEventListener("scroll", updateRailMenuStyle, true);
    };
  }, [fitOpen, placement, updateRailMenuStyle]);

  return (
    <div
      ref={menuRef}
      className={`${styles.fitControl} relative ${railOpen ? "h-8 min-w-[104px]" : "flex h-9 items-center"}`}
      onKeyDown={onKeyDown}
      onBlurCapture={(event) => {
        if (fitOpen && event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) close(false);
      }}
    >
      {fitOpen ? (
        <div
          ref={popupRef} id={menuId} role="menu" aria-label="Floor plan fit"
          data-testid="fit-menu"
          className="absolute z-[200] rounded-[2px] border border-[var(--border-2)] bg-[var(--bg-chrome)] p-0.5 shadow-[0_10px_24px_rgba(0,0,0,0.45)]"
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
          {FIT_OPTIONS.map((option) => (
            <button
              type="button" role="menuitem"
              key={option.id}
              onClick={(event) => {
                fitHandlers[option.id]();
                close(event.detail === 0);
              }}
              data-active={zoomMode === option.id}
              className="flex h-8 w-full items-center gap-1.5 rounded px-2 text-left text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] data-[active=true]:text-[var(--text-primary)]"
            >
              <FitIcon mode={option.id} />
              <span>{option.label}</span>
            </button>
          ))}
        </div>
      ) : null}
      <button
        ref={fitButtonRef}
        type="button"
        onClick={(event) => {
          keyboardOpen.current = event.detail === 0;
          if (!fitOpen && placement === "rail") {
            updateRailMenuStyle();
          }
          setFitOpen((open) => !open);
        }}
        onKeyDown={(event) => {
          if (!fitOpen && ["ArrowDown", "ArrowUp"].includes(event.key)) {
            event.preventDefault();
            event.stopPropagation();
            keyboardOpen.current = true;
            if (placement === "rail") updateRailMenuStyle();
            setFitOpen(true);
          }
        }}
        aria-label="Fit options"
        aria-haspopup="menu"
        aria-controls={fitOpen ? menuId : undefined}
        aria-expanded={fitOpen}
        data-active={zoomMode !== "custom"}
        className={`h-8 rounded-[2px] text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)] data-[active=true]:text-[var(--text-primary)] ${railOpen ? "flex w-full items-center justify-between gap-1 px-1.5" : "relative w-9"}`}
      >
        {railOpen ? (
          <>
            <FitIcon mode={selectedFitMode} />
            <span>{getFitLabel(zoomMode)}</span>
          </>
        ) : null}
        <svg
          viewBox="0 0 12 12"
          aria-hidden="true"
          className={
            railOpen
              ? "h-3 w-3"
              : "absolute left-0.5 top-1/2 h-3 w-3 -translate-y-1/2"
          }
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.8"
        >
          {!railOpen ? (
            <path d="M7.5 2.5 4 6l3.5 3.5" />
          ) : fitOpen ? (
            <path d="M2.5 4.5 6 8 9.5 4.5" />
          ) : (
            <path d="M2.5 7.5 6 4 9.5 7.5" />
          )}
        </svg>
        {!railOpen ? (
          <span className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2">
            <FitIcon mode={selectedFitMode} />
          </span>
        ) : null}
      </button>
    </div>
  );
}
