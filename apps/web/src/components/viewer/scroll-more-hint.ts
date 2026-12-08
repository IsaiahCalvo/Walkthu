import { useCallback, useEffect, useState, type RefObject } from "react";

/**
 * Walkthru paints no scrollbars (as Survey), so a box that scrolls says so
 * with a fade at the edge that has more (#782). True while rows sit past the
 * box's top or bottom edge; one point of slack keeps zoom rounding quiet.
 */
export function scrollEdges(box: { scrollTop: number; clientHeight: number; scrollHeight: number }) {
  return {
    above: box.scrollTop > 1,
    below: box.scrollTop + box.clientHeight < box.scrollHeight - 1,
  };
}

export function useScrollEdges(ref: RefObject<HTMLElement | null>, active: boolean) {
  const [edges, setEdges] = useState({ above: false, below: false });
  const measure = useCallback(() => {
    const box = ref.current;
    if (!box) return;
    const next = scrollEdges(box);
    setEdges((current) =>
      current.above === next.above && current.below === next.below ? current : next,
    );
  }, [ref]);
  useEffect(() => {
    if (!active) return;
    const box = ref.current;
    if (!box) return;
    measure();
    box.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(box);
    if (box.firstElementChild) observer?.observe(box.firstElementChild);
    return () => {
      box.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, [active, measure, ref]);
  return edges;
}
