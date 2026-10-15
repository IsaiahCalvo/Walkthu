"use client";

import { cloneElement, isValidElement, useCallback, useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** Shared by the viewer and Notes; asChild preserves toolbar grid/flex tracks. */
export function ToolButtonTooltip({ label, children, asChild = false, disabled = false, boundarySelector }: {
  label: string; children: ReactNode; asChild?: boolean; disabled?: boolean; boundarySelector?: string;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const tooltip = useRef<HTMLSpanElement>(null);
  const pointerFocus = useRef(false);
  const pointerCleanup = useRef<(() => void) | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const visible = !disabled && anchor;
  const portalRoot = anchor?.closest("dialog[data-notes-expanded]") ?? anchor?.ownerDocument.body;
  const cancelHide = useCallback(() => {
    if (hideTimer.current !== null) clearTimeout(hideTimer.current);
    hideTimer.current = null;
  }, []);
  const hide = useCallback(() => { cancelHide(); setAnchor(null); }, [cancelHide]);
  const leave = () => {
    cancelHide();
    // Bridge the gap between the trigger and its hoverable label.
    hideTimer.current = setTimeout(hide, 150);
  };
  const show = (element: HTMLElement) => {
    cancelHide();
    if (!disabled && element.getAttribute("aria-expanded") !== "true") setAnchor(element);
  };
  useEffect(() => () => { cancelHide(); pointerCleanup.current?.(); }, [cancelHide]);

  useLayoutEffect(() => {
    if (!visible || !portalRoot) return;
    const owner = anchor.ownerDocument, view = owner.defaultView;
    if (!view) return;
    const position = () => {
      const popup = tooltip.current;
      if (!popup) return;
      if (!anchor.isConnected || anchor.getAttribute("aria-expanded") === "true") { setAnchor(null); return; }
      const rect = anchor.getBoundingClientRect();
      const viewport = view.visualViewport;
      const boundary = boundarySelector ? anchor.closest(boundarySelector)?.getBoundingClientRect() : null;
      const left = Math.max(viewport?.offsetLeft ?? 0, boundary?.left ?? 0) + 4;
      const top = Math.max(viewport?.offsetTop ?? 0, boundary?.top ?? 0) + 4;
      const right = Math.min((viewport?.offsetLeft ?? 0) + (viewport?.width ?? view.innerWidth), boundary?.right ?? Infinity) - 4;
      const bottom = Math.min((viewport?.offsetTop ?? 0) + (viewport?.height ?? view.innerHeight), boundary?.bottom ?? Infinity) - 4;
      popup.style.maxWidth = `${Math.max(0, right - left)}px`;
      const size = popup.getBoundingClientRect();
      popup.style.left = `${Math.max(left, Math.min(right - size.width, rect.left + (rect.width - size.width) / 2))}px`;
      popup.style.top = `${Math.max(top, Math.min(bottom - size.height, rect.bottom + 8 + size.height > bottom ? rect.top - size.height - 8 : rect.bottom + 8))}px`;
      popup.style.visibility = "visible";
    };
    position();
    view.addEventListener("resize", position);
    view.addEventListener("scroll", position, true);
    view.visualViewport?.addEventListener("resize", position);
    view.visualViewport?.addEventListener("scroll", position);
    const resize = typeof ResizeObserver !== "undefined" ? new ResizeObserver(position) : null;
    resize?.observe(anchor);
    const boundary = boundarySelector ? anchor.closest(boundarySelector) : null;
    if (boundary) resize?.observe(boundary);
    return () => {
      resize?.disconnect();
      view.removeEventListener("resize", position);
      view.removeEventListener("scroll", position, true);
      view.visualViewport?.removeEventListener("resize", position);
      view.visualViewport?.removeEventListener("scroll", position);
    };
  }, [visible, anchor, portalRoot, boundarySelector, label]);

  useEffect(() => {
    if (!visible) return;
    const owner = anchor.ownerDocument;
    const dismiss = (event: globalThis.PointerEvent) => {
      // Labels accept hover without moving focus or a native text selection.
      if (tooltip.current?.contains(event.target as Node)) event.preventDefault();
      hide();
    };
    const otherButton = (event: Event) => {
      const target = event.target;
      if (target instanceof Element && target.closest("button") && !anchor.contains(target)) hide();
    };
    const focusOutside = (event: FocusEvent) => {
      const target = event.target as Node | null;
      if (!anchor.contains(target) && !tooltip.current?.contains(target)) hide();
    };
    const escape = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") hide(); };
    owner.addEventListener("pointerdown", dismiss, true);
    owner.addEventListener("pointerover", otherButton, true);
    owner.addEventListener("mouseover", otherButton, true);
    owner.addEventListener("focusin", focusOutside, true);
    owner.addEventListener("keydown", escape, true);
    return () => {
      owner.removeEventListener("pointerdown", dismiss, true);
      owner.removeEventListener("pointerover", otherButton, true);
      owner.removeEventListener("mouseover", otherButton, true);
      owner.removeEventListener("focusin", focusOutside, true);
      owner.removeEventListener("keydown", escape, true);
    };
  }, [visible, anchor, hide]);

  const events: HTMLAttributes<HTMLElement> = {
    onPointerEnter: event => {
      // A mouse may be attached even when the primary pointer is touch.
      if (event.pointerType === "mouse") show(event.currentTarget);
    },
    onMouseEnter: event => {
      // Pointer events distinguish real hover from touch compatibility mouse events.
      if (!event.currentTarget.ownerDocument.defaultView?.PointerEvent &&
        !(event.nativeEvent as MouseEvent & { sourceCapabilities?: { firesTouchEvents: boolean } }).sourceCapabilities?.firesTouchEvents) show(event.currentTarget);
    },
    onMouseLeave: leave,
    onFocus: event => {
      // Touch focus can arrive after pointerup has already released the guard.
      if (!pointerFocus.current && event.target.matches(":focus-visible")) show(event.currentTarget);
    },
    onBlur: () => { pointerFocus.current = false; hide(); },
    onPointerDownCapture: event => {
      pointerCleanup.current?.();
      pointerFocus.current = true;
      hide();
      const owner = event.currentTarget.ownerDocument;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const release = () => { timer = setTimeout(() => { pointerFocus.current = false; cleanup(); }, 0); };
      const cleanup = () => {
        clearTimeout(timer);
        owner.removeEventListener("pointerup", release, true);
        owner.removeEventListener("pointercancel", release, true);
      };
      owner.addEventListener("pointerup", release, { once: true, capture: true });
      owner.addEventListener("pointercancel", release, { once: true, capture: true });
      pointerCleanup.current = cleanup;
    },
    onClickCapture: hide,
    onKeyDownCapture: () => { pointerFocus.current = false; },
  };
  let trigger: ReactNode;
  if (asChild && isValidElement<HTMLAttributes<HTMLElement>>(children)) {
    const original = children.props;
    // cloneElement stores these event callbacks; it never invokes them during render.
    // eslint-disable-next-line react-hooks/refs
    trigger = cloneElement(children, {
      onPointerEnter: event => { original.onPointerEnter?.(event); events.onPointerEnter?.(event); },
      onMouseEnter: event => { original.onMouseEnter?.(event); events.onMouseEnter?.(event); },
      onMouseLeave: event => { original.onMouseLeave?.(event); events.onMouseLeave?.(event); },
      onFocus: event => { original.onFocus?.(event); events.onFocus?.(event); },
      onBlur: event => { original.onBlur?.(event); events.onBlur?.(event); },
      onPointerDownCapture: event => { original.onPointerDownCapture?.(event); events.onPointerDownCapture?.(event); },
      onClickCapture: event => { original.onClickCapture?.(event); events.onClickCapture?.(event); },
      onKeyDownCapture: event => { original.onKeyDownCapture?.(event); events.onKeyDownCapture?.(event); },
    });
  } else {
    trigger = <span className="inline-flex shrink-0" {...events}>{children}</span>;
  }
  return <>{trigger}{visible && portalRoot ? createPortal(<span ref={tooltip} role="tooltip"
    className="pointer-events-auto fixed z-[999999] rounded border border-[#2a3140] bg-[#1e1e1e] px-2 py-1 text-[11px] font-medium text-[#e8e2d4] shadow-[0_4px_16px_rgba(0,0,0,0.6)]"
    onPointerEnter={cancelHide} onMouseEnter={cancelHide} onMouseLeave={leave} onMouseDown={event => event.preventDefault()}
    style={{ visibility: "hidden", whiteSpace: "normal", overflowWrap: "anywhere" }}>{label}</span>, portalRoot) : null}</>;
}
