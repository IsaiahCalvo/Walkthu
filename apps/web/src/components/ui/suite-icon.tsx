import type { CSSProperties } from "react";
import type { SuiteIconShape } from "@/vendor/survey-look/suiteIcons";

/**
 * One of Survey's icons, drawn from the file all three apps share
 * (vendor/survey-look/suiteIcons.js, KAL-1023). Never type a shared icon's
 * path into Walkthru: change Survey's Icons.jsx, then copy the file with
 * scripts/sync-survey-look.mjs.
 */
export function SuiteIcon({
  icon,
  size,
  className,
  style,
  ...data
}: {
  icon: SuiteIconShape;
  /** Pixels; left out, the caller's CSS sizes it. */
  size?: number;
  className?: string;
  style?: CSSProperties;
  [data: `data-${string}`]: string | undefined;
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox={icon.box}
      fill="none"
      className={className}
      style={style}
      {...data}
      dangerouslySetInnerHTML={{ __html: icon.body }}
    />
  );
}

/** The same icon's shapes alone, for a caller that draws its own 24-unit <svg>. */
export function suiteGlyph(icon: SuiteIconShape) {
  return <g dangerouslySetInnerHTML={{ __html: icon.body }} />;
}
