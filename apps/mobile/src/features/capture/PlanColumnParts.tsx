import { type ComponentProps, type ReactNode } from "react";
import { defineAnimation, type AnimationObject, type SharedValue, useAnimatedReaction, useDerivedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { PlanRaster } from "./PlanRaster";
import { MarkAdjustment } from "./MarkAdjustment";
import { PAGE_GLIDE_MS } from "./pageGlideMath";
import { easeOutCubic, mountedPages, mountedWithHeld, pageView, pickCurrentPage, type ColumnLayout, type ColumnView } from "./pageColumn";

/**
 * The pieces of the phone plan's page column (PlanView with `column`) that
 * need hooks of their own: they are mounted only for a column, so a single
 * page never runs them.
 */

type GlideAnimation = AnimationObject<ColumnView> & { startTime: number; from: ColumnView };

/**
 * Survey's page move (utils/pageScrollGlide.js): the column glides down or up
 * to `toY` over 250ms, easing out, from `startY` (one screen short of a far
 * target, so a long jump shows the last screen only). Scale and the sideways
 * place stay. Reduce motion lands at once.
 */
export function withPageGlide(startY: number | null, toY: number): ColumnView {
  "worklet";
  return defineAnimation<GlideAnimation>({ scale: 1, x: 0, y: toY }, () => {
    "worklet";
    return {
      isHigherOrder: true,
      current: { scale: 1, x: 0, y: toY },
      startTime: 0,
      from: { scale: 1, x: 0, y: toY },
      onStart(animation: GlideAnimation, value, timestamp) {
        const now = value as ColumnView;
        animation.from = { scale: now.scale, x: now.x, y: startY ?? now.y };
        animation.startTime = timestamp;
        animation.current = animation.from;
      },
      onFrame(animation: GlideAnimation, timestamp) {
        const { from } = animation;
        if (animation.reduceMotion) {
          animation.current = { scale: from.scale, x: from.x, y: toY };
          return true;
        }
        const t = (timestamp - animation.startTime) / PAGE_GLIDE_MS;
        const done = t >= 1;
        animation.current = { scale: from.scale, x: from.x, y: done ? toY : from.y + (toY - from.y) * easeOutCubic(t) };
        return done;
      },
    };
  }) as unknown as ColumnView;
}

/**
 * Follows the column on the UI thread: the page you are looking at (Survey's
 * largest visible share) for the header's count, and which pages are near
 * enough to draw. Each reaches the screen only when it changes.
 */
export function ColumnWatch({ transform, layout, boxHeight, current, hold, onCurrent, onRange }: {
  transform: SharedValue<ColumnView>;
  layout: ColumnLayout;
  boxHeight: number;
  /** The page counted now (an index into the column). */
  current: SharedValue<number>;
  /** A page move under way: its page and where it lands; the count holds on it till then. */
  hold: SharedValue<{ index: number; page: number; y: number } | null>;
  onCurrent: (index: number) => void;
  onRange: (first: number, last: number) => void;
}) {
  useAnimatedReaction(() => {
    const view = transform.value;
    const held = hold.value;
    const landed = Boolean(held && Math.abs(view.y - held.y) < 0.5);
    const index = held ? held.index : pickCurrentPage(layout, view, boxHeight, current.value);
    // The page a move lands on draws early, but a far jump never mounts
    // every page between (at most mountedPages' 8).
    const range = mountedWithHeld(mountedPages(layout, view, boxHeight), index, layout.tops.length);
    return { index, landed, first: range ? range.first : -1, last: range ? range.last : -1 };
  }, (next, previous) => {
    if (next.landed) hold.value = null;
    if (next.index >= 0 && next.index !== previous?.index) {
      current.value = next.index;
      scheduleOnRN(onCurrent, next.index);
    }
    if (next.first !== previous?.first || next.last !== previous?.last) scheduleOnRN(onRange, next.first, next.last);
  }, [layout, boxHeight, onCurrent, onRange]);
  return null;
}

/** One page's picture in the column, placed by the column's view. */
export function ColumnRaster({ transform, layout, index, ...props }: Omit<ComponentProps<typeof PlanRaster>, "transform"> & {
  transform: SharedValue<ColumnView>; layout: ColumnLayout; index: number;
}) {
  const view = useDerivedValue(() => pageView(layout, index, transform.value), [layout, index]);
  return <PlanRaster {...props} transform={view} />;
}

/** The selected mark's grips and quick bar, placed on its page of the column. */
export function ColumnAdjustment({ transform, layout, index, ...props }: Omit<ComponentProps<typeof MarkAdjustment>, "zoom"> & {
  transform: SharedValue<ColumnView>; layout: ColumnLayout; index: number;
}): ReactNode {
  const view = useDerivedValue(() => pageView(layout, index, transform.value), [layout, index]);
  return <MarkAdjustment {...props} zoom={view} />;
}
