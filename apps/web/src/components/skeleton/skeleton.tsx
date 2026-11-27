/**
 * Survey's shared loading skeletons (its components/Skeleton.jsx), the
 * standard Walkthru matches (KAL-850): still blocks shaped like the real rows,
 * a 300ms wait so a fast load shows nothing, then a 240ms fade. No shimmer and
 * no pulse anywhere. Every loading list builds from these pieces so the look
 * is the same everywhere; styles live in ./skeleton.css.
 */
import type { CSSProperties, ElementType, ReactNode } from "react";
import "./skeleton.css";

export const SKELETON_SHOW_AFTER_MS = 300;

// Fixed "random" widths, so rows look like real text but never move between
// renders (Survey's WIDTHS).
const WIDTHS = [62, 48, 71, 55, 66, 43, 58, 69, 51, 60];
export const skeletonWidth = (i: number, scale = 1) =>
  `${Math.round(WIDTHS[i % WIDTHS.length]! * scale)}%`;

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

export function SkeletonBlock({
  w = "100%",
  h = 10,
  round = false,
  paper = false,
  className = "",
  style,
}: {
  w?: number | string;
  h?: number | string;
  round?: boolean;
  paper?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const cls = ["sk-block", round && "is-round", paper && "is-paper", className]
    .filter(Boolean)
    .join(" ");
  return (
    <span
      aria-hidden="true"
      data-skeleton-block="true"
      className={cls}
      style={{ width: w, height: h, ...style }}
    />
  );
}

/** The announced wrapper: one status for screen readers, fades in after the wait. */
export function Skeleton({
  label = "Loading…",
  className = "",
  immediate = false,
  style,
  children,
  as: Tag = "div",
}: {
  label?: string;
  className?: string;
  immediate?: boolean;
  style?: CSSProperties;
  children?: ReactNode;
  as?: ElementType;
}) {
  return (
    <Tag
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-skeleton="true"
      data-sk-immediate={immediate ? "true" : undefined}
      className={`sk ${className}`.trim()}
      style={style}
    >
      <span className="sk-visually-hidden">{label}</span>
      {children}
    </Tag>
  );
}

/**
 * Plain list rows: an optional small leading shape (a page, a dot), a title
 * line and a shorter second line, split by hairlines.
 */
export function ListRowsSkeleton({
  rows = 3,
  label = "Loading…",
  lead = "none",
  secondLine = true,
  as,
  className = "",
}: {
  rows?: number;
  label?: string;
  lead?: "none" | "paper" | "round";
  secondLine?: boolean;
  as?: ElementType;
  className?: string;
}) {
  return (
    <Skeleton label={label} as={as} className={`sk-list-rows ${className}`.trim()}>
      {range(rows).map((i) => (
        <div className="sk-list-row" key={i} aria-hidden="true">
          {lead === "paper" ? <SkeletonBlock w={22} h={30} paper /> : null}
          {lead === "round" ? <SkeletonBlock w={18} h={18} round /> : null}
          <span className="sk-stack">
            <SkeletonBlock w={skeletonWidth(i)} h={11} />
            {secondLine ? <SkeletonBlock w={skeletonWidth(i + 3, 0.6)} h={9} /> : null}
          </span>
        </div>
      ))}
    </Skeleton>
  );
}

/** Viewer side panels while their first rows are found (Survey's SearchResultsSkeleton). */
export function PanelRowsSkeleton({
  groups = 2,
  label = "Loading…",
  className = "",
}: {
  groups?: number;
  label?: string;
  className?: string;
}) {
  return (
    <Skeleton label={label} className={`sk-panel ${className}`.trim()}>
      {range(groups).map((g) => (
        <div key={g} aria-hidden="true">
          <div className="sk-panel-head">
            <SkeletonBlock w={46} h={8} />
          </div>
          {range(3 - Math.min(g, 2)).map((i) => (
            <div className="sk-panel-row" key={i}>
              <SkeletonBlock w={skeletonWidth(i + g * 3, 1.3)} h={9} />
              <SkeletonBlock w={skeletonWidth(i + g * 3 + 5, 0.7)} h={9} />
            </div>
          ))}
        </div>
      ))}
    </Skeleton>
  );
}

/** A page-shaped thumbnail not drawn yet: Survey's faint still tint on white paper. */
export function PaperSweep() {
  return <span className="sk-paper-sweep" aria-hidden="true" data-skeleton-paper="true" />;
}
