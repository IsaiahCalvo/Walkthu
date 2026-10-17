"use client";

// Ported from Survey's PdfjsViewerContainer. The host provides a scroll-like
// surface backed by its live transform rather than changing PDF page identity.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { normalizeWheelDelta } from "../viewer-transform";
import { getViewportScrollbarAxis } from "./utils/pdfViewportScrollbar";

const VIEWPORT_SCROLLBAR_SIZE = 12;
const VIEWPORT_SCROLLBAR_FADE_MS = 200;
const VIEWPORT_SCROLLBAR_HOLD_MS = 700;

// `onScrollbarGrab` stops any in-flight pan glide. These rails live OUTSIDE the
// scroller, so the scroller's own pointer/wheel listeners never see them: a
// thumb drag or a rail wheel would otherwise write scrollTop every pointermove
// while a coast wrote it every frame, and the two would fight each other.
export function SurveyViewportScrollbars({ scrollerRef, viewportRef, contentRef, previewMetrics, disabled = false, onScrollbarGrab }) {
  const scrollbarGrabRef = useRef(onScrollbarGrab);
  useLayoutEffect(() => { scrollbarGrabRef.current = onScrollbarGrab; }, [onScrollbarGrab]);
  const takeScrollerFromGlide = useCallback(() => { scrollbarGrabRef.current?.(); }, []);
  const [visible, setVisible] = useState(false);
  const [painted, setPainted] = useState(false);
  const visibleRef = useRef(false);
  const paintedTimerRef = useRef(null);
  const [hoveredAxis, setHoveredAxis] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [measuredMetrics, setMeasuredMetrics] = useState({});
  const fadeTimerRef = useRef(null);
  const hoveredAxisRef = useRef(null);
  const frameRef = useRef(0);
  const dragRef = useRef(null);
  const horizontalRailRef = useRef(null);
  const verticalRailRef = useRef(null);
  const horizontalThumbRef = useRef(null);
  const verticalThumbRef = useRef(null);

  // Measure on activation; the observer below covers viewport and page layout.
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || disabled) return;
    const metrics = {
      viewportWidth: scroller.clientWidth, viewportHeight: scroller.clientHeight,
      contentWidth: scroller.scrollWidth, contentHeight: scroller.scrollHeight,
      scrollLeft: scroller.scrollLeft, scrollTop: scroller.scrollTop,
    };
    setMeasuredMetrics(previous => Object.keys(metrics).every(key => previous[key] === metrics[key]) ? previous : metrics);
  }, [scrollerRef, disabled]);

  const requestFrame = useCallback(() => {
    if (frameRef.current) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = 0;
      const scroller = scrollerRef.current;
      if (scroller) setMeasuredMetrics({
        viewportWidth: scroller.clientWidth, viewportHeight: scroller.clientHeight,
        contentWidth: scroller.scrollWidth, contentHeight: scroller.scrollHeight,
        scrollLeft: scroller.scrollLeft, scrollTop: scroller.scrollTop,
      });
    });
  }, [scrollerRef]);

  const showThenFade = useCallback(() => {
    // UX: layout can emit scroll events while a fitting page settles; never reveal stale rails.
    const scroller = scrollerRef.current;
    if (!scroller || Math.max(scroller.scrollWidth - scroller.clientWidth, scroller.scrollHeight - scroller.clientHeight) <= 0) return;
    visibleRef.current = true;
    setVisible(true);
    setPainted(true);
    if (paintedTimerRef.current) clearTimeout(paintedTimerRef.current);
    const finishPaint = () => {
      paintedTimerRef.current = null;
      if (visibleRef.current) return;
      // A delayed render can finish the CSS fade after the timer deadline.
      const rails = [verticalRailRef.current, horizontalRailRef.current].filter(Boolean);
      if (rails.some(rail => Number(getComputedStyle(rail).opacity) > 0)) {
        paintedTimerRef.current = setTimeout(finishPaint, 16);
        return;
      }
      setPainted(false);
    };
    paintedTimerRef.current = setTimeout(finishPaint, VIEWPORT_SCROLLBAR_HOLD_MS + VIEWPORT_SCROLLBAR_FADE_MS);
    if (fadeTimerRef.current) clearTimeout(fadeTimerRef.current);
    fadeTimerRef.current = setTimeout(() => {
      fadeTimerRef.current = null;
      if (!dragRef.current && !hoveredAxisRef.current) {
        visibleRef.current = false;
        setVisible(false);
      }
    }, VIEWPORT_SCROLLBAR_HOLD_MS);
  }, [scrollerRef]);

  const forwardRailWheel = useCallback((event) => {
    const scrollerNode = scrollerRef.current;
    if (!scrollerNode) return;
    event.preventDefault();
    event.stopPropagation();
    // The rail sits outside the scroller, so its onWheelStopGlide never fires.
    takeScrollerFromGlide();
    if (event.ctrlKey || event.metaKey) {
      scrollerNode.dispatchEvent(new WheelEvent('wheel', {
        deltaX: event.deltaX,
        deltaY: event.deltaY,
        deltaZ: event.deltaZ,
        deltaMode: event.deltaMode,
        clientX: event.clientX,
        clientY: event.clientY,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        bubbles: true,
        cancelable: true,
      }));
      return;
    }
    let deltaX = normalizeWheelDelta(event.deltaX, event.deltaMode, scrollerNode.clientWidth);
    let deltaY = normalizeWheelDelta(event.deltaY, event.deltaMode, scrollerNode.clientHeight);
    if (event.shiftKey && deltaX === 0) {
      deltaX = deltaY;
      deltaY = 0;
    }
    scrollerNode.scrollLeft += deltaX;
    scrollerNode.scrollTop += deltaY;
    showThenFade();
    requestFrame();
  }, [requestFrame, scrollerRef, showThenFade, takeScrollerFromGlide]);

  // Hover can hold a rail already shown by scroll/zoom; hidden rails never
  // wake just because a page tool moves near the viewport edge.
  const hoverRail = (axis) => {
    hoveredAxisRef.current = axis;
    setHoveredAxis(axis);
    showThenFade();
  };


  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || disabled) return undefined;
    const onScroll = () => {
      showThenFade();
      requestFrame();
    };
    const onScrollbarProximityLeave = () => {
      if (dragRef.current || !hoveredAxisRef.current) return;
      hoveredAxisRef.current = null;
      setHoveredAxis(null);
      showThenFade();
    };
    // UX: resizing can add an overflow axis before any scroll or zoom event.
    // UX: observe-time delivery only measures; a real box resize may reveal
    // a rail. Document layout settling must not flash a phantom scrollbar.
    let lastBox = null;
    const observer = new ResizeObserver(([entry]) => {
      const box = entry.contentRect;
      const resized = lastBox && (box.width !== lastBox.width || box.height !== lastBox.height);
      // UX: measure before reveal so stale thumbs cannot flash on a page that fits.
      const metrics = {
        viewportWidth: scroller.clientWidth, viewportHeight: scroller.clientHeight,
        contentWidth: scroller.scrollWidth, contentHeight: scroller.scrollHeight,
        scrollLeft: scroller.scrollLeft, scrollTop: scroller.scrollTop,
      };
      const maxScroll = Math.max(metrics.contentWidth - metrics.viewportWidth, metrics.contentHeight - metrics.viewportHeight);
      // ResizeObserver runs before paint; commit the measured axes in this frame.
      flushSync(() => {
        setMeasuredMetrics(metrics);
        if (resized && maxScroll > 0) showThenFade();
      });
      lastBox = { width: box.width, height: box.height };
      requestFrame();
    });
    if (viewportRef.current) observer.observe(viewportRef.current);
    if (contentRef.current) observer.observe(contentRef.current);
    scroller.addEventListener('pointerleave', onScrollbarProximityLeave, { passive: true });
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      observer.disconnect();
      scroller.removeEventListener('pointerleave', onScrollbarProximityLeave);
      scroller.removeEventListener('scroll', onScroll);
    };
  }, [disabled, requestFrame, scrollerRef, viewportRef, contentRef, showThenFade]);

  useLayoutEffect(() => {
    if (!previewMetrics || disabled) return;
    showThenFade();
    requestFrame();
  }, [disabled, previewMetrics, requestFrame, showThenFade]);

  useEffect(() => {
    if (disabled) return undefined;
    const onPointerMove = (event) => {
      const drag = dragRef.current;
      const scroller = scrollerRef.current;
      if (!drag || !scroller || drag.travel <= 0) return;
      const pointer = drag.axis === 'horizontal' ? event.clientX : event.clientY;
      const nextThumbStart = Math.max(0, Math.min(drag.travel, drag.thumbStart + pointer - drag.pointerStart));
      const nextScroll = (nextThumbStart / drag.travel) * drag.maxScroll;
      if (drag.axis === 'horizontal') {
        if (horizontalThumbRef.current) horizontalThumbRef.current.style.left = `${nextThumbStart + 6}px`;
        scroller.scrollLeft = nextScroll;
      } else {
        if (verticalThumbRef.current) verticalThumbRef.current.style.top = `${nextThumbStart + 6}px`;
        scroller.scrollTop = nextScroll;
      }
      requestFrame();
    };
    const finishDrag = (event) => {
      if (!dragRef.current) return;
      const axis = dragRef.current.axis;
      const rail = axis === 'vertical' ? verticalRailRef.current : horizontalRailRef.current;
      const rect = rail?.getBoundingClientRect();
      const hovered = event.type !== 'pointercancel' && rect
        && event.clientX >= rect.left && event.clientX <= rect.right
        && event.clientY >= rect.top && event.clientY <= rect.bottom ? axis : null;
      dragRef.current = null;
      setDragging(false);
      hoveredAxisRef.current = hovered;
      setHoveredAxis(hovered);
      showThenFade();
      document.documentElement.style.removeProperty('cursor');
      document.documentElement.style.removeProperty('user-select');
    };
    window.addEventListener('pointermove', onPointerMove, true);
    window.addEventListener('pointerup', finishDrag, true);
    window.addEventListener('pointercancel', finishDrag, true);
    return () => {
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('pointerup', finishDrag, true);
      window.removeEventListener('pointercancel', finishDrag, true);
      if (fadeTimerRef.current) clearTimeout(fadeTimerRef.current);
      if (paintedTimerRef.current) clearTimeout(paintedTimerRef.current);
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
      frameRef.current = 0;
      fadeTimerRef.current = null;
      paintedTimerRef.current = null;
      // Walkthru keeps inactive viewers mounted. End ownership when disabled
      // so returning to a tab cannot resume an old pointer drag or faded rail.
      dragRef.current = null;
      hoveredAxisRef.current = null;
      visibleRef.current = false;
      setDragging(false);
      setHoveredAxis(null);
      setVisible(false);
      setPainted(false);
      document.documentElement.style.removeProperty('cursor');
      document.documentElement.style.removeProperty('user-select');
    };
  }, [disabled, requestFrame, scrollerRef, showThenFade]);

  const scroller = measuredMetrics;
  const viewportWidth = previewMetrics?.viewportWidth ?? scroller?.viewportWidth ?? 0;
  const viewportHeight = previewMetrics?.viewportHeight ?? scroller?.viewportHeight ?? 0;
  const contentWidth = previewMetrics?.contentWidth ?? scroller?.contentWidth ?? viewportWidth;
  const contentHeight = previewMetrics?.contentHeight ?? scroller?.contentHeight ?? viewportHeight;
  const scrollLeft = previewMetrics?.scrollLeft ?? scroller?.scrollLeft ?? 0;
  const scrollTop = previewMetrics?.scrollTop ?? scroller?.scrollTop ?? 0;
  // UX: equal rail ends unless the other axis needs a shared corner.
  const horizontalTrackSize = Math.max(0, viewportWidth - (contentHeight > viewportHeight ? VIEWPORT_SCROLLBAR_SIZE : 0));
  const verticalTrackSize = Math.max(0, viewportHeight - (contentWidth > viewportWidth ? VIEWPORT_SCROLLBAR_SIZE : 0));
  const horizontal = getViewportScrollbarAxis({
    viewportSize: viewportWidth,
    contentSize: contentWidth,
    scrollOffset: scrollLeft,
    trackSize: horizontalTrackSize,
  });
  const vertical = getViewportScrollbarAxis({
    viewportSize: viewportHeight,
    contentSize: contentHeight,
    scrollOffset: scrollTop,
    trackSize: verticalTrackSize,
  });

  const hasVertical = vertical.maxScroll > 0;
  const hasHorizontal = horizontal.maxScroll > 0;
  useEffect(() => {
    const rails = [verticalRailRef.current, horizontalRailRef.current].filter(Boolean);
    rails.forEach((rail) => rail.addEventListener('wheel', forwardRailWheel, { passive: false }));
    return () => rails.forEach((rail) => rail.removeEventListener('wheel', forwardRailWheel));
  }, [forwardRailWheel, disabled, hasVertical, hasHorizontal]);

  if (disabled) return null;

  const startDrag = (event, axis, metrics) => {
    event.preventDefault();
    event.stopPropagation();
    // Grabbing the thumb beats an in-flight glide, exactly like grabbing the
    // page itself does - the hand on the shuttle is the one steering.
    takeScrollerFromGlide();
    const pointer = axis === 'horizontal' ? event.clientX : event.clientY;
    dragRef.current = {
      axis,
      pointerStart: pointer,
      thumbStart: metrics.start - 6,
      travel: metrics.travel,
      maxScroll: metrics.maxScroll,
    };
    setHoveredAxis(axis);
    setDragging(true);
    document.documentElement.style.cursor = 'grabbing';
    document.documentElement.style.userSelect = 'none';
    showThenFade();
    if (fadeTimerRef.current) clearTimeout(fadeTimerRef.current);
  };

  const finishFade = (event) => {
    if (event.target !== event.currentTarget || event.propertyName !== 'opacity' || visibleRef.current) return;
    if (paintedTimerRef.current) clearTimeout(paintedTimerRef.current);
    paintedTimerRef.current = null;
    setPainted(false);
  };

  const railStyle = {
    position: 'absolute',
    zIndex: 80,
    opacity: visible ? 1 : 0,
    // UX: scroll/zoom reveals the rail at once; only its disappearance fades.
    transition: visible ? 'none' : `opacity ${VIEWPORT_SCROLLBAR_FADE_MS}ms ease-in-out, background-color ${VIEWPORT_SCROLLBAR_FADE_MS}ms ease-in-out`,
    background: 'transparent',
    pointerEvents: 'none',
  };
  const thumbStyle = {
    position: 'absolute',
    background: 'var(--text-3)',
    borderRadius: 999,
    cursor: dragging ? 'grabbing' : 'grab',
    touchAction: 'none',
    pointerEvents: painted ? 'auto' : 'none',
    transition: 'width 120ms ease-out, height 120ms ease-out',
  };

  return (
    <>
      {vertical.maxScroll > 0 && <div
        ref={verticalRailRef}
        // KAL-66: a pointer-only drawing of the scroll position; the page
        // itself scrolls from the keyboard. Hidden from assistive tech (its
        // labels stay for the debug specs that find it by them).
        aria-label="Viewport vertical scroll bar"
        aria-hidden="true"
        onTransitionEnd={finishFade}
        onPointerDown={takeScrollerFromGlide}
        onPointerEnter={() => hoverRail('vertical')}
        onPointerMove={() => hoverRail('vertical')}
        onPointerLeave={() => {
          if (dragRef.current) return;
          hoveredAxisRef.current = null;
          setHoveredAxis(null);
          showThenFade();
        }}
        style={{ ...railStyle, top: 0, right: 0, bottom: horizontal.maxScroll > 0 ? VIEWPORT_SCROLLBAR_SIZE : 0, width: VIEWPORT_SCROLLBAR_SIZE }}
      >
        <div
          ref={verticalThumbRef}
          aria-label="Scrollbar shuttle"
          onPointerDown={(event) => startDrag(event, 'vertical', vertical)}
          style={{
            ...thumbStyle,
            top: vertical.start,
            left: 6,
            transform: 'translateX(-50%)',
            width: hoveredAxis === 'vertical' ? 6 : 3,
            height: vertical.size,
          }}
        />
      </div>}
      {horizontal.maxScroll > 0 && <div
        ref={horizontalRailRef}
        aria-label="Viewport horizontal scroll bar"
        aria-hidden="true"
        onTransitionEnd={finishFade}
        onPointerDown={takeScrollerFromGlide}
        onPointerEnter={() => hoverRail('horizontal')}
        onPointerMove={() => hoverRail('horizontal')}
        onPointerLeave={() => {
          if (dragRef.current) return;
          hoveredAxisRef.current = null;
          setHoveredAxis(null);
          showThenFade();
        }}
        style={{ ...railStyle, left: 0, right: vertical.maxScroll > 0 ? VIEWPORT_SCROLLBAR_SIZE : 0, bottom: 0, height: VIEWPORT_SCROLLBAR_SIZE }}
      >
        <div
          ref={horizontalThumbRef}
          aria-label="Scrollbar shuttle"
          onPointerDown={(event) => startDrag(event, 'horizontal', horizontal)}
          style={{
            ...thumbStyle,
            left: horizontal.start,
            top: 6,
            transform: 'translateY(-50%)',
            width: horizontal.size,
            height: hoveredAxis === 'horizontal' ? 6 : 3,
          }}
        />
      </div>}
    </>
  );
}
